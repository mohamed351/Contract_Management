import { serviceDocument } from "@/lib/odata/handler";

export async function GET(request: Request) {
  return serviceDocument(request);
}
