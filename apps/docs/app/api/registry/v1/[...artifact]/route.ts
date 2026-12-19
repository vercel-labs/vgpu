import { methodNotAllowedResponse, optionsResponse, registryArtifactResponse } from '../../../../../lib/registry-api/http-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RouteContext = { params: Promise<{ artifact: string[] }> };

// index.json, <kind>/<slug>/manifest.json and <kind>/<slug>/files/<path>.raw, all from the tree
// generated before the build. The store allowlists each path against the published catalogue.
async function serve(request: Request, method: 'GET' | 'HEAD', context: RouteContext): Promise<Response> {
  const { artifact } = await context.params;
  return registryArtifactResponse(request, method, artifact);
}

export const GET = (request: Request, context: RouteContext) => serve(request, 'GET', context);
export const HEAD = (request: Request, context: RouteContext) => serve(request, 'HEAD', context);
export const OPTIONS = (_request: Request) => optionsResponse();
export const POST = (_request: Request, _context: RouteContext) => methodNotAllowedResponse();
export const PUT = POST;
export const PATCH = POST;
export const DELETE = POST;
