#define FUSE_USE_VERSION 26
#include <errno.h>
#include <fcntl.h>
#include <fuse.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>

#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
typedef SOCKET sock_t;
#define CLOSESOCK closesocket
typedef struct fuse_stat ts_stat;
typedef fuse_mode_t mode_t;
typedef fuse_off_t ts_off;
#define timespec fuse_timespec
#ifndef S_IFDIR
#define S_IFDIR 0040000
#endif
#ifndef S_IFREG
#define S_IFREG 0100000
#endif
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <unistd.h>
typedef int sock_t;
#define CLOSESOCK close
typedef struct stat ts_stat;
typedef off_t ts_off;
#endif

static int g_port = 0;
static char g_token[80];
static sock_t g_sock = 0;
#ifdef _WIN32
static CRITICAL_SECTION g_lock;
#else
#include <pthread.h>
static pthread_mutex_t g_lock = PTHREAD_MUTEX_INITIALIZER;
#endif

static void lock_io(void) {
#ifdef _WIN32
  EnterCriticalSection(&g_lock);
#else
  pthread_mutex_lock(&g_lock);
#endif
}

static void unlock_io(void) {
#ifdef _WIN32
  LeaveCriticalSection(&g_lock);
#else
  pthread_mutex_unlock(&g_lock);
#endif
}

static int send_all(sock_t fd, const char *buf, size_t len) {
  size_t sent = 0;
  while (sent < len) {
#ifdef _WIN32
    int n = send(fd, buf + sent, (int)(len - sent), 0);
#else
    ssize_t n = send(fd, buf + sent, len - sent, 0);
#endif
    if (n <= 0) return -1;
    sent += (size_t)n;
  }
  return 0;
}

static int recv_line(sock_t fd, char *out, size_t cap) {
  size_t used = 0;
  while (used + 1 < cap) {
    char ch;
#ifdef _WIN32
    int n = recv(fd, &ch, 1, 0);
#else
    ssize_t n = recv(fd, &ch, 1, 0);
#endif
    if (n <= 0) return -1;
    if (ch == '\n') {
      out[used] = 0;
      return 0;
    }
    out[used++] = ch;
  }
  return -1;
}

static int json_ok(const char *json) {
  return strstr(json, "\"ok\":true") != NULL;
}

static int json_error(const char *json) {
  if (strstr(json, "ENOENT")) return -ENOENT;
  if (strstr(json, "EEXIST")) return -EEXIST;
  if (strstr(json, "ENOTEMPTY")) return -ENOTEMPTY;
  if (strstr(json, "EISDIR")) return -EISDIR;
  if (strstr(json, "EACCES")) return -EACCES;
  return -EIO;
}

static int json_string(const char *json, const char *key, char *out, size_t cap) {
  char pattern[64];
  snprintf(pattern, sizeof(pattern), "\"%s\":\"", key);
  const char *start = strstr(json, pattern);
  if (!start) return -1;
  start += strlen(pattern);
  size_t i = 0;
  while (*start && *start != '"' && i + 1 < cap) out[i++] = *start++;
  out[i] = 0;
  return 0;
}

static long json_number(const char *json, const char *key) {
  char pattern[64];
  snprintf(pattern, sizeof(pattern), "\"%s\":", key);
  const char *start = strstr(json, pattern);
  if (!start) return 0;
  return strtol(start + strlen(pattern), NULL, 10);
}

static void json_escape(const char *in, char *out, size_t cap) {
  size_t j = 0;
  for (size_t i = 0; in[i] && j + 2 < cap; i++) {
    if (in[i] == '"' || in[i] == '\\') out[j++] = '\\';
    out[j++] = in[i];
  }
  out[j] = 0;
}

static int rpc(const char *payload, char *response, size_t cap) {
  lock_io();
  int rc = -1;
  if (send_all(g_sock, payload, strlen(payload)) == 0 && send_all(g_sock, "\n", 1) == 0) {
    rc = recv_line(g_sock, response, cap);
  }
  unlock_io();
  return rc;
}

static const char *rel_path(const char *path) {
  if (!path || strcmp(path, "/") == 0) return "";
  return path[0] == '/' ? path + 1 : path;
}

static int ts_getattr(const char *path, ts_stat *st) {
  char escaped[1024], payload[1400], response[8192];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"stat\",\"path\":\"%s\"}", escaped);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  memset(st, 0, sizeof(*st));
  char kind[16];
  json_string(response, "kind", kind, sizeof(kind));
  if (strcmp(kind, "folder") == 0) {
    st->st_mode = S_IFDIR | 0755;
    st->st_nlink = 2;
  } else {
    st->st_mode = S_IFREG | 0644;
    st->st_nlink = 1;
    st->st_size = json_number(response, "size");
  }
#ifdef _WIN32
  st->st_mtim.tv_sec = json_number(response, "mtime") / 1000;
#else
  st->st_mtime = (time_t)(json_number(response, "mtime") / 1000);
#endif
  return 0;
}

static int ts_readdir(const char *path, void *buf, fuse_fill_dir_t filler, ts_off offset, struct fuse_file_info *fi) {
  (void)offset;
  (void)fi;
  char escaped[1024], payload[1400], response[65536];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"list\",\"path\":\"%s\"}", escaped);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  filler(buf, ".", NULL, 0);
  filler(buf, "..", NULL, 0);
  const char *entries = strstr(response, "\"entries\":[");
  if (!entries) return 0;
  entries = strchr(entries, '[');
  if (!entries) return 0;
  entries++;
  while (*entries && *entries != ']') {
    while (*entries == ',' || *entries == ' ') entries++;
    if (*entries != '"') break;
    entries++;
    char name[256];
    size_t i = 0;
    while (*entries && *entries != '"' && i + 1 < sizeof(name)) name[i++] = *entries++;
    name[i] = 0;
    if (*entries == '"') entries++;
    if (name[0]) filler(buf, name, NULL, 0);
  }
  return 0;
}

static int ts_open(const char *path, struct fuse_file_info *fi) {
  (void)fi;
  ts_stat st;
  return ts_getattr(path, &st);
}

static int ts_read(const char *path, char *buf, size_t size, ts_off offset, struct fuse_file_info *fi) {
  (void)fi;
  char escaped[1024], payload[1500];
  char *response = malloc(size * 2 + 4096);
  if (!response) return -ENOMEM;
  json_escape(rel_path(path), escaped, sizeof(escaped));
  {
    struct fuse_context *ctx = fuse_get_context();
    int pid = ctx ? (int)ctx->pid : 0;
    snprintf(payload, sizeof(payload), "{\"op\":\"read\",\"path\":\"%s\",\"offset\":%lld,\"size\":%zu,\"pid\":%d}", escaped, (long long)offset, size, pid);
  }
  int rc = rpc(payload, response, size * 2 + 4096);
  if (rc != 0) {
    free(response);
    return -EIO;
  }
  if (!json_ok(response)) {
    int err = json_error(response);
    free(response);
    return err;
  }
  char *data = strstr(response, "\"data\":\"");
  if (!data) {
    free(response);
    return 0;
  }
  data += 8;
  /* base64 decode */
  static const char *tbl = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  size_t out = 0;
  int val = 0, valb = -8;
  for (; *data && *data != '"'; data++) {
    if (*data == '=') break;
    const char *p = strchr(tbl, *data);
    if (!p) continue;
    val = (val << 6) + (int)(p - tbl);
    valb += 6;
    if (valb >= 0) {
      if (out < size) buf[out++] = (char)((val >> valb) & 0xFF);
      valb -= 8;
    }
  }
  free(response);
  return (int)out;
}

static int b64_encode(const unsigned char *in, size_t len, char *out, size_t cap) {
  static const char *tbl = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  size_t j = 0;
  for (size_t i = 0; i < len; i += 3) {
    unsigned int n = in[i] << 16;
    if (i + 1 < len) n |= in[i + 1] << 8;
    if (i + 2 < len) n |= in[i + 2];
    if (j + 4 >= cap) return -1;
    out[j++] = tbl[(n >> 18) & 63];
    out[j++] = tbl[(n >> 12) & 63];
    out[j++] = (i + 1 < len) ? tbl[(n >> 6) & 63] : '=';
    out[j++] = (i + 2 < len) ? tbl[n & 63] : '=';
  }
  out[j] = 0;
  return (int)j;
}

static int ts_write(const char *path, const char *buf, size_t size, ts_off offset, struct fuse_file_info *fi) {
  (void)fi;
  char escaped[1024];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  size_t cap = size * 2 + 1600;
  char *payload = malloc(cap);
  char *encoded = malloc(size * 2 + 8);
  char response[1024];
  if (!payload || !encoded) {
    free(payload);
    free(encoded);
    return -ENOMEM;
  }
  if (b64_encode((const unsigned char *)buf, size, encoded, size * 2 + 8) < 0) {
    free(payload);
    free(encoded);
    return -EIO;
  }
  snprintf(payload, cap, "{\"op\":\"write\",\"path\":\"%s\",\"offset\":%lld,\"data\":\"%s\"}", escaped, (long long)offset, encoded);
  int rc = rpc(payload, response, sizeof(response));
  free(payload);
  free(encoded);
  if (rc != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return (int)size;
}

static int ts_create(const char *path, mode_t mode, struct fuse_file_info *fi) {
  (void)mode;
  (void)fi;
  char escaped[1024], payload[1400], response[1024];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"create\",\"path\":\"%s\"}", escaped);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return 0;
}

static int ts_truncate(const char *path, ts_off size) {
  char escaped[1024], payload[1400], response[1024];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"truncate\",\"path\":\"%s\",\"size\":%lld}", escaped, (long long)size);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return 0;
}

static int ts_flush(const char *path, struct fuse_file_info *fi) {
  (void)fi;
  char escaped[1024], payload[1400], response[1024];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"flush\",\"path\":\"%s\"}", escaped);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return 0;
}

static int ts_mkdir(const char *path, mode_t mode) {
  (void)mode;
  char escaped[1024], payload[1400], response[1024];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"mkdir\",\"path\":\"%s\"}", escaped);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return 0;
}

static int ts_unlink(const char *path) {
  char escaped[1024], payload[1400], response[1024];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"unlink\",\"path\":\"%s\"}", escaped);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return 0;
}

static int ts_rmdir(const char *path) {
  char escaped[1024], payload[1400], response[1024];
  json_escape(rel_path(path), escaped, sizeof(escaped));
  snprintf(payload, sizeof(payload), "{\"op\":\"rmdir\",\"path\":\"%s\"}", escaped);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return 0;
}

static int ts_rename(const char *from, const char *to) {
  char a[1024], b[1024], payload[2400], response[1024];
  json_escape(rel_path(from), a, sizeof(a));
  json_escape(rel_path(to), b, sizeof(b));
  snprintf(payload, sizeof(payload), "{\"op\":\"rename\",\"path\":\"%s\",\"to\":\"%s\"}", a, b);
  if (rpc(payload, response, sizeof(response)) != 0) return -EIO;
  if (!json_ok(response)) return json_error(response);
  return 0;
}

static int ts_utimens(const char *path, const struct timespec tv[2]) {
  (void)path;
  (void)tv;
  return 0;
}

static int ts_chmod(const char *path, mode_t mode) {
  (void)path;
  (void)mode;
  return 0;
}

#ifdef _WIN32
static int ts_chown(const char *path, unsigned int uid, unsigned int gid) {
#else
static int ts_chown(const char *path, uid_t uid, gid_t gid) {
#endif
  (void)path;
  (void)uid;
  (void)gid;
  return 0;
}

static struct fuse_operations ops = {
  .getattr = ts_getattr,
  .readdir = ts_readdir,
  .open = ts_open,
  .read = ts_read,
  .write = ts_write,
  .create = ts_create,
  .truncate = ts_truncate,
  .flush = ts_flush,
  .mkdir = ts_mkdir,
  .unlink = ts_unlink,
  .rmdir = ts_rmdir,
  .rename = ts_rename,
  .utimens = ts_utimens,
  .chmod = ts_chmod,
  .chown = ts_chown,
};

static int connect_server(void) {
#ifdef _WIN32
  WSADATA wsa;
  WSAStartup(MAKEWORD(2, 2), &wsa);
  InitializeCriticalSection(&g_lock);
#endif
  g_sock = socket(AF_INET, SOCK_STREAM, 0);
  struct sockaddr_in addr;
  memset(&addr, 0, sizeof(addr));
  addr.sin_family = AF_INET;
  addr.sin_port = htons((uint16_t)g_port);
  addr.sin_addr.s_addr = htonl(0x7f000001);
  if (connect(g_sock, (struct sockaddr *)&addr, sizeof(addr)) != 0) return -1;
  char payload[160], response[128];
  snprintf(payload, sizeof(payload), "{\"token\":\"%s\"}\n", g_token);
  if (send_all(g_sock, payload, strlen(payload)) != 0) return -1;
  if (recv_line(g_sock, response, sizeof(response)) != 0) return -1;
  return json_ok(response) ? 0 : -1;
}

int main(int argc, char **argv) {
  if (argc < 3) {
    fprintf(stderr, "uso: tscloud-drive <porta> <ponto-de-montagem>\n");
    return 1;
  }
  g_port = atoi(argv[1]);
  if (!fgets(g_token, sizeof(g_token), stdin)) {
    fprintf(stderr, "token em falta\n");
    return 1;
  }
  g_token[strcspn(g_token, "\r\n")] = 0;
  if (!g_token[0]) {
    fprintf(stderr, "token em falta\n");
    return 1;
  }
  if (connect_server() != 0) {
    fprintf(stderr, "nao foi possivel ligar ao cliente\n");
    return 1;
  }
  char *fuse_argv[] = { argv[0], argv[2], "-f", "-s", "-o", "fsname=TSCloud", NULL };
  return fuse_main(6, fuse_argv, &ops, NULL);
}
