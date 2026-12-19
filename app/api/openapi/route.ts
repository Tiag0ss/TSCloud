import { corsJson, corsOptions } from "@/lib/cors";
import { openApiSpec } from "@/lib/openapi";
import { requestOrigin } from "@/lib/origin";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(request: Request) {
  return corsJson(openApiSpec(requestOrigin(request)));
}
