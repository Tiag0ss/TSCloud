export function openApiSpec(origin: string) {
  return {
    openapi: "3.0.3",
    info: {
      title: "TSCloud Public API",
      version: "1.0.0",
      description:
        "Public API for listing, downloading and uploading files. Authenticate with OAuth2 authorization code and PKCE. Create a client in the developer page, then send the access token as a Bearer header.",
    },
    servers: [{ url: origin }],
    tags: [
      { name: "OAuth2" },
      { name: "Account" },
      { name: "Nodes" },
      { name: "Files" },
    ],
    components: {
      securitySchemes: {
        oauth2: {
          type: "oauth2",
          flows: {
            authorizationCode: {
              authorizationUrl: `${origin}/oauth/authorize`,
              tokenUrl: `${origin}/api/oauth/token`,
              scopes: {
                "files.read": "List and download files",
                "files.write": "Upload files",
              },
            },
          },
        },
      },
      schemas: {
        Error: {
          type: "object",
          properties: { error: { type: "string" } },
        },
        Node: {
          type: "object",
          properties: {
            id: { type: "string" },
            parentId: { type: "string", nullable: true },
            kind: { type: "string", enum: ["folder", "file"] },
            name: { type: "string" },
            mime: { type: "string" },
            size: { type: "integer" },
            version: { type: "integer" },
            updatedAt: { type: "string", format: "date-time" },
            locked: { type: "boolean" },
            protected: { type: "boolean" },
            access: { type: "string", enum: ["owner", "read", "edit"] },
            ownerName: { type: "string" },
          },
        },
        Token: {
          type: "object",
          properties: {
            access_token: { type: "string" },
            token_type: { type: "string", example: "Bearer" },
            expires_in: { type: "integer" },
            refresh_token: { type: "string" },
            scope: { type: "string" },
          },
        },
      },
    },
    paths: {
      "/api/oauth/token": {
        post: {
          tags: ["OAuth2"],
          summary: "Exchange an authorization code or refresh token",
          requestBody: {
            required: true,
            content: {
              "application/x-www-form-urlencoded": {
                schema: {
                  type: "object",
                  required: ["grant_type", "client_id", "client_secret"],
                  properties: {
                    grant_type: { type: "string", enum: ["authorization_code", "refresh_token"] },
                    client_id: { type: "string" },
                    client_secret: { type: "string" },
                    code: { type: "string" },
                    redirect_uri: { type: "string" },
                    code_verifier: { type: "string" },
                    refresh_token: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Tokens", content: { "application/json": { schema: { $ref: "#/components/schemas/Token" } } } },
            "400": { description: "Invalid grant", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
            "401": { description: "Invalid client", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          },
        },
      },
      "/api/v1/me": {
        get: {
          tags: ["Account"],
          summary: "Current account",
          security: [{ oauth2: ["files.read"] }],
          responses: {
            "200": { description: "Account" },
            "401": { description: "Unauthorized" },
          },
        },
      },
      "/api/v1/nodes": {
        get: {
          tags: ["Nodes"],
          summary: "List a folder",
          security: [{ oauth2: ["files.read"] }],
          parameters: [
            {
              name: "parentId",
              in: "query",
              schema: { type: "string" },
              description: "Folder id. Omit for My files. Use home for the account root.",
            },
          ],
          responses: {
            "200": { description: "Folder listing" },
            "401": { description: "Unauthorized" },
            "423": { description: "Folder is locked" },
          },
        },
      },
      "/api/v1/nodes/{id}": {
        get: {
          tags: ["Nodes"],
          summary: "Read node metadata",
          security: [{ oauth2: ["files.read"] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: {
            "200": { description: "Node", content: { "application/json": { schema: { $ref: "#/components/schemas/Node" } } } },
            "404": { description: "Not found" },
          },
        },
      },
      "/api/v1/nodes/{id}/unlock": {
        post: {
          tags: ["Nodes"],
          summary: "Unlock a password-protected folder",
          security: [{ oauth2: ["files.read"] }],
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { type: "object", properties: { password: { type: "string" } } },
              },
            },
          },
          responses: {
            "200": { description: "Unlocked" },
            "403": { description: "Wrong password" },
          },
        },
      },
      "/api/v1/files/{id}": {
        get: {
          tags: ["Files"],
          summary: "Download a file",
          security: [{ oauth2: ["files.read"] }],
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string" } },
            { name: "download", in: "query", schema: { type: "string", enum: ["1"] } },
          ],
          responses: {
            "200": { description: "File bytes", content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
            "404": { description: "Not found" },
          },
        },
      },
      "/api/v1/files": {
        post: {
          tags: ["Files"],
          summary: "Upload a file",
          security: [{ oauth2: ["files.write"] }],
          parameters: [
            { name: "parentId", in: "query", schema: { type: "string" }, description: "Destination folder. Defaults to My files. The account root accepts folders only." },
            { name: "name", in: "query", schema: { type: "string" }, description: "File name when sending the raw body." },
          ],
          requestBody: {
            required: true,
            content: {
              "application/octet-stream": { schema: { type: "string", format: "binary" } },
              "multipart/form-data": {
                schema: {
                  type: "object",
                  properties: {
                    file: { type: "string", format: "binary" },
                    parentId: { type: "string" },
                    name: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Stored file" },
            "413": { description: "File too large" },
          },
        },
      },
    },
  };
}
