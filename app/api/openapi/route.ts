import { corsJson, corsOptions } from "@/lib/cors";
import { openApiSpec } from "@/lib/openapi";
import { requestOrigin } from "@/lib/origin";

export async function OPTIONS(request: Request) {
  return corsOptions(request);
}

export async function GET(request: Request) {
  return corsJson(request, openApiSpec(requestOrigin(request)));
}
