import { handleStorageRequest } from '../server/storageHandler.ts';

export async function GET(request: Request): Promise<Response> {
  try {
    return await handleStorageRequest(request);
  } catch (err) {
    console.error('[api/storage] GET failure:', err);
    return Response.json({ error: 'Cloud storage GET request failed.' }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    return await handleStorageRequest(request);
  } catch (err) {
    console.error('[api/storage] POST failure:', err);
    return Response.json({ error: 'Cloud storage POST request failed.' }, { status: 500 });
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    return await handleStorageRequest(request);
  } catch (err) {
    console.error('[api/storage] DELETE failure:', err);
    return Response.json({ error: 'Cloud storage DELETE request failed.' }, { status: 500 });
  }
}
