// @vitest-environment node
// During a server render nothing goes out: the Node process has no user session. A suspending query gets Next's own
// "render this on the client" signal, so its boundary settles and the page's loading form is sent (CU-17tkuw6g5tv).

import { expect, it, vi } from 'vitest';
import { apiClient } from './api-client';

it('sends nothing on the server and bails out to a client render', async () => {
  const send = vi.spyOn(globalThis, 'fetch');

  await expect(apiClient.post('/api/graphql', { query: '{ me }' })).rejects.toMatchObject({
    digest: 'BAILOUT_TO_CLIENT_SIDE_RENDERING',
  });
  expect(send).not.toHaveBeenCalled();
});
