#define FUSE_USE_VERSION 26
#include <errno.h>
#include <fcntl.h>
#include <fuse.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <time.h>

#ifndef UTIME_NOW
#define UTIME_NOW ((1l << 30) - 1l)
#endif
#ifndef UTIME_OMIT
#define UTIME_OMIT ((1l << 30) - 2l)
#endif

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

enum {
  OP_STAT = 1,
  OP_LIST = 2,
  OP_READ = 3,
  OP_WRITE = 4,
  OP_CREATE = 5,
  OP_TRUNCATE = 6,
  OP_FLUSH = 7,
  OP_MKDIR = 8,
  OP_UNLINK = 9,
  OP_RMDIR = 10,
  OP_RENAME = 11,
  OP_REFRESH = 12,
  OP_UTIMENS = 13
};

enum {
  ST_OK = 0,
  ST_ENOENT = 1,
  ST_EEXIST = 2,
  ST_ENOTEMPTY = 3,
  ST_EISDIR = 4,
  ST_EACCES = 5
};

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

static int recv_all(sock_t fd, void *buf, size_t len) {
  size_t got = 0;
  while (got < len) {
#ifdef _WIN32
    int n = recv(fd, (char *)buf + got, (int)(len - got), 0);
#else
    ssize_t n = recv(fd, (char *)buf + got, len - got, 0);
#endif
    if (n <= 0) return -1;
    got += (size_t)n;
  }
  return 0;
}

static int recv_line(sock_t fd, char *out, size_t cap) {
  size_t used = 0;
  while (used + 1 < cap) {
    char ch;
    if (recv_all(fd, &ch, 1) != 0) return -1;
    if (ch == '\n') {
      out[used] = 0;
      return 0;
    }
    out[used++] = ch;
  }
  return -1;
}

static void put_u16(unsigned char *out, unsigned int value) {
  out[0] = (unsigned char)((value >> 8) & 0xff);
  out[1] = (unsigned char)(value & 0xff);
}

static void put_u32(unsigned char *out, unsigned int value) {
  out[0] = (unsigned char)((value >> 24) & 0xff);
  out[1] = (unsigned char)((value >> 16) & 0xff);
  out[2] = (unsigned char)((value >> 8) & 0xff);
  out[3] = (unsigned char)(value & 0xff);
}

static void put_u64(unsigned char *out, unsigned long long value) {
  for (int i = 7; i >= 0; i--) {
    out[i] = (unsigned char)(value & 0xff);
    value >>= 8;
  }
}

static unsigned int get_u16(const unsigned char *in) {
  return ((unsigned int)in[0] << 8) | in[1];
}

static unsigned int get_u32(const unsigned char *in) {
  return ((unsigned int)in[0] << 24) | ((unsigned int)in[1] << 16) | ((unsigned int)in[2] << 8) | in[3];
}

static unsigned long long get_u64(const unsigned char *in) {
  unsigned long long value = 0;
  for (int i = 0; i < 8; i++) value = (value << 8) | in[i];
  return value;
}

static int status_errno(unsigned char status) {
  if (status == ST_ENOENT) return -ENOENT;
  if (status == ST_EEXIST) return -EEXIST;
  if (status == ST_ENOTEMPTY) return -ENOTEMPTY;
  if (status == ST_EISDIR) return -EISDIR;
  if (status == ST_EACCES) return -EACCES;
  return -EIO;
}

static const char *rel_path(const char *path) {
  if (!path || strcmp(path, "/") == 0) return "";
  return path[0] == '/' ? path + 1 : path;
}

static int rpc(const unsigned char *payload, size_t payload_len, unsigned char *status, unsigned char **body, size_t *body_len) {
  unsigned char header[4];
  unsigned char reply[4];
  unsigned char *frame = NULL;
  unsigned int length;
  lock_io();
  put_u32(header, (unsigned int)payload_len);
  if (send_all(g_sock, (const char *)header, 4) != 0 || send_all(g_sock, (const char *)payload, payload_len) != 0) {
    unlock_io();
    return -1;
  }
  if (recv_all(g_sock, reply, 4) != 0) {
    unlock_io();
    return -1;
  }
  length = get_u32(reply);
  if (length < 1 || length > 2 * 1024 * 1024) {
    unlock_io();
    return -1;
  }
  frame = malloc(length);
  if (!frame) {
    unlock_io();
    return -1;
  }
  if (recv_all(g_sock, frame, length) != 0) {
    free(frame);
    unlock_io();
    return -1;
  }
  unlock_io();
  *status = frame[0];
  *body_len = length - 1;
  *body = malloc(*body_len ? *body_len : 1);
  if (!*body) {
    free(frame);
    return -1;
  }
  if (*body_len) memcpy(*body, frame + 1, *body_len);
  free(frame);
  return 0;
}

static int append_path(unsigned char *out, size_t cap, size_t *used, const char *path) {
  size_t len = strlen(path);
  if (len > 65535 || *used + 2 + len > cap) return -1;
  put_u16(out + *used, (unsigned int)len);
  *used += 2;
  memcpy(out + *used, path, len);
  *used += len;
  return 0;
}

static int simple_op(unsigned char op, const char *path) {
  unsigned char payload[1600];
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0;
  payload[0] = op;
  if (append_path(payload, sizeof(payload), &used, rel_path(path)) != 0) return -EIO;
  if (rpc(payload, used, &status, &body, &body_len) != 0) return -EIO;
  free(body);
  return status == ST_OK ? 0 : status_errno(status);
}

static int ts_getattr(const char *path, ts_stat *st) {
  unsigned char payload[1600];
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0;
  payload[0] = OP_STAT;
  if (append_path(payload, sizeof(payload), &used, rel_path(path)) != 0) return -EIO;
  if (rpc(payload, used, &status, &body, &body_len) != 0) return -EIO;
  if (status != ST_OK || body_len < 17) {
    int err = status == ST_OK ? -EIO : status_errno(status);
    free(body);
    return err;
  }
  memset(st, 0, sizeof(*st));
  if (body[0] == 0) {
    st->st_mode = S_IFDIR | 0755;
    st->st_nlink = 2;
  } else {
    st->st_mode = S_IFREG | 0644;
    st->st_nlink = 1;
    st->st_size = (ts_off)get_u64(body + 1);
  }
#ifdef _WIN32
  st->st_mtim.tv_sec = (time_t)(get_u64(body + 9) / 1000);
#else
  st->st_mtime = (time_t)(get_u64(body + 9) / 1000);
#endif
  free(body);
  return 0;
}

static int ts_readdir(const char *path, void *buf, fuse_fill_dir_t filler, ts_off offset, struct fuse_file_info *fi) {
  unsigned char payload[1600];
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0, pos = 4;
  unsigned int count;
  (void)offset;
  (void)fi;
  payload[0] = OP_LIST;
  if (append_path(payload, sizeof(payload), &used, rel_path(path)) != 0) return -EIO;
  if (rpc(payload, used, &status, &body, &body_len) != 0) return -EIO;
  if (status != ST_OK || body_len < 4) {
    int err = status == ST_OK ? -EIO : status_errno(status);
    free(body);
    return err;
  }
  filler(buf, ".", NULL, 0);
  filler(buf, "..", NULL, 0);
  count = get_u32(body);
  for (unsigned int i = 0; i < count; i++) {
    unsigned int len;
    char name[512];
    if (pos + 2 > body_len) break;
    len = get_u16(body + pos);
    pos += 2;
    if (pos + len > body_len || len + 1 > sizeof(name)) break;
    memcpy(name, body + pos, len);
    name[len] = 0;
    pos += len;
    if (name[0]) filler(buf, name, NULL, 0);
  }
  free(body);
  return 0;
}

static int ts_open(const char *path, struct fuse_file_info *fi) {
  (void)fi;
  ts_stat st;
  return ts_getattr(path, &st);
}

static int ts_read(const char *path, char *buf, size_t size, ts_off offset, struct fuse_file_info *fi) {
  unsigned char payload[1600];
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0;
  struct fuse_context *ctx = fuse_get_context();
  (void)fi;
  payload[0] = OP_READ;
  put_u64(payload + used, (unsigned long long)offset);
  used += 8;
  put_u32(payload + used, (unsigned int)size);
  used += 4;
  put_u32(payload + used, ctx ? (unsigned int)ctx->pid : 0);
  used += 4;
  if (append_path(payload, sizeof(payload), &used, rel_path(path)) != 0) return -EIO;
  if (rpc(payload, used, &status, &body, &body_len) != 0) return -EIO;
  if (status != ST_OK) {
    int err = status_errno(status);
    free(body);
    return err;
  }
  if (body_len > size) body_len = size;
  memcpy(buf, body, body_len);
  free(body);
  return (int)body_len;
}

static int ts_write(const char *path, const char *buf, size_t size, ts_off offset, struct fuse_file_info *fi) {
  unsigned char *payload;
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0, cap;
  const char *rel = rel_path(path);
  (void)fi;
  cap = 1 + 8 + 2 + strlen(rel) + size;
  payload = malloc(cap);
  if (!payload) return -ENOMEM;
  payload[0] = OP_WRITE;
  put_u64(payload + used, (unsigned long long)offset);
  used += 8;
  if (append_path(payload, cap, &used, rel) != 0) {
    free(payload);
    return -EIO;
  }
  memcpy(payload + used, buf, size);
  used += size;
  if (rpc(payload, used, &status, &body, &body_len) != 0) {
    free(payload);
    return -EIO;
  }
  free(payload);
  if (status != ST_OK || body_len < 4) {
    int err = status == ST_OK ? -EIO : status_errno(status);
    free(body);
    return err;
  }
  free(body);
  return (int)size;
}

static int ts_create(const char *path, mode_t mode, struct fuse_file_info *fi) {
  (void)mode;
  (void)fi;
  return simple_op(OP_CREATE, path);
}

static int ts_truncate(const char *path, ts_off size) {
  unsigned char payload[1600];
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0;
  payload[0] = OP_TRUNCATE;
  put_u64(payload + used, (unsigned long long)size);
  used += 8;
  if (append_path(payload, sizeof(payload), &used, rel_path(path)) != 0) return -EIO;
  if (rpc(payload, used, &status, &body, &body_len) != 0) return -EIO;
  free(body);
  return status == ST_OK ? 0 : status_errno(status);
}

static int ts_flush(const char *path, struct fuse_file_info *fi) {
  (void)fi;
  return simple_op(OP_FLUSH, path);
}

static int ts_mkdir(const char *path, mode_t mode) {
  (void)mode;
  return simple_op(OP_MKDIR, path);
}

static int ts_unlink(const char *path) {
  return simple_op(OP_UNLINK, path);
}

static int ts_rmdir(const char *path) {
  return simple_op(OP_RMDIR, path);
}

static int ts_rename(const char *from, const char *to) {
  unsigned char payload[3200];
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0;
  payload[0] = OP_RENAME;
  if (append_path(payload, sizeof(payload), &used, rel_path(from)) != 0) return -EIO;
  if (append_path(payload, sizeof(payload), &used, rel_path(to)) != 0) return -EIO;
  if (rpc(payload, used, &status, &body, &body_len) != 0) return -EIO;
  free(body);
  return status == ST_OK ? 0 : status_errno(status);
}

static int ts_utimens(const char *path, const struct timespec tv[2]) {
  unsigned char payload[1600];
  unsigned char status = 0;
  unsigned char *body = NULL;
  size_t used = 1, body_len = 0;
  unsigned long long mtime;
  if (!tv || tv[1].tv_nsec == UTIME_NOW) {
    mtime = (unsigned long long)time(NULL) * 1000ULL;
  } else if (tv[1].tv_nsec == UTIME_OMIT) {
    return 0;
  } else {
    mtime = (unsigned long long)tv[1].tv_sec * 1000ULL + (unsigned long long)(tv[1].tv_nsec / 1000000);
  }
  payload[0] = OP_UTIMENS;
  put_u64(payload + used, mtime);
  used += 8;
  if (append_path(payload, sizeof(payload), &used, rel_path(path)) != 0) return -EIO;
  if (rpc(payload, used, &status, &body, &body_len) != 0) return -EIO;
  free(body);
  return status == ST_OK ? 0 : status_errno(status);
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
  return strstr(response, "\"ok\":true") != NULL ? 0 : -1;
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
  char *fuse_argv[] = { argv[0], argv[2], "-f", "-s", "-o", "fsname=TSCloud,big_writes,max_write=1048576,max_read=1048576", NULL };
  return fuse_main(6, fuse_argv, &ops, NULL);
}
