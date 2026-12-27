/**
 * get_active_alarms refuses arguments its input schema does not list. A
 * misspelled optional argument (qurey for query) used to be ignored, so the
 * call ran without the filter the caller asked for and returned unfiltered
 * alarms as a success. include_total_count and force_refresh are read by the
 * handler, so the schema lists them and they are accepted. The HTTP layer is
 * stubbed.
 */

import type { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { FirewallaMCPServer } from '../../src/server.js';
import { FirewallaClient } from '../../src/firewalla/client.js';
import { GetActiveAlarmsHandler } from '../../src/tools/handlers/security.js';
import { logger } from '../../src/monitoring/logger.js';

const BOX = '11111111-2222-3333-4444-555555555555';
let axiosGet: jest.Mock;

jest.mock('axios', () => {
  const get: jest.Mock = jest.fn();
  const instance = {
    interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
    get,
  };
  return { create: jest.fn(() => instance), isAxiosError: () => false };
});

function makeClient() {
  const client = new FirewallaClient({
    mspToken: 'test-token',
    mspId: 'test.firewalla.net',
    apiTimeout: 30000,
    rateLimit: 100,
    cacheTtl: 300,
    defaultPageSize: 100,
    maxPageSize: 10000,
  } as any);
  const request = jest.fn(
    async (..._args: Parameters<FirewallaClient['request']>) => ({
      count: 0,
      results: [],
    })
  );
  (client as any).request = request;
  return { client, request };
}

beforeEach(() => {
  axiosGet = (
    new FirewallaClient({
      mspToken: 't',
      mspId: 'x.firewalla.net',
    } as any) as any
  ).api.get as jest.Mock;
  axiosGet.mockReset();
  axiosGet.mockImplementation(async (url: string) => ({
    status: 200,
    data: url === '/v2/alarms' ? { count: 0, results: [] } : [],
    config: { url },
  }));
});

describe('get_active_alarms unknown arguments', () => {
  it('refuses a misspelled qurey instead of returning unfiltered alarms', async () => {
    const { client, request } = makeClient();
    const res = await new GetActiveAlarmsHandler().execute(
      { qurey: 'type:1', limit: 50 } as any,
      client
    );

    expect(res.isError).toBe(true);
    expect(JSON.stringify(res)).toContain("Unknown argument: 'qurey'");
    expect(request).not.toHaveBeenCalled();
  });

  it('names every unknown argument at once', async () => {
    const { client, request } = makeClient();
    const res = await new GetActiveAlarmsHandler().execute(
      { query: 'type:1', qurey: 'type:1', limt: 5 } as any,
      client
    );

    expect(res.isError).toBe(true);
    const body = JSON.stringify(res);
    expect(body).toContain("Unknown arguments: 'qurey', 'limt'");
    expect(body).toContain('allowed_arguments');
    expect(request).not.toHaveBeenCalled();
  });

  it('still accepts the schema arguments, including include_total_count and force_refresh', async () => {
    const { client, request } = makeClient();
    const res = await new GetActiveAlarmsHandler().execute(
      {
        query: 'type:1',
        limit: 50,
        sortBy: 'timestamp:desc',
        include_total_count: false,
        force_refresh: true,
      },
      client
    );

    expect(res.isError).toBeFalsy();
    expect(request).toHaveBeenCalled();
  });
});

describe('get_active_alarms listed schema', () => {
  let client: Client;
  let tool: Tool | undefined;
  const savedWriteFlag = process.env.FIREWALLA_ENABLE_WRITE_TOOLS;

  beforeAll(async () => {
    jest.spyOn(logger, 'info').mockImplementation(() => undefined);
    jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    delete process.env.FIREWALLA_ENABLE_WRITE_TOOLS;
    const server = (new FirewallaMCPServer() as any).server as Server;
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'unknown-args-test', version: '0.0.0' });
    await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
    tool = (await client.listTools()).tools.find(
      t => t.name === 'get_active_alarms'
    );
  });

  afterAll(async () => {
    await client.close();
    jest.restoreAllMocks();
    if (savedWriteFlag === undefined) {
      delete process.env.FIREWALLA_ENABLE_WRITE_TOOLS;
    } else {
      process.env.FIREWALLA_ENABLE_WRITE_TOOLS = savedWriteFlag;
    }
  });

  it('lists the arguments the handler accepts', () => {
    expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(
      expect.arrayContaining([
        'query',
        'groupBy',
        'sortBy',
        'limit',
        'cursor',
        'include_total_count',
        'force_refresh',
      ])
    );
  });

  it('rejects qurey through tools/call and sends no request', async () => {
    const result = await client.callTool({
      name: 'get_active_alarms',
      arguments: { qurey: 'type:1', limit: 50 },
    });

    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("'qurey'");
    expect(axiosGet).not.toHaveBeenCalled();
  });

  it('accepts query through tools/call', async () => {
    const result = await client.callTool({
      name: 'get_active_alarms',
      arguments: { query: 'type:1', limit: 50 },
    });

    expect(result.isError).toBeFalsy();
    expect(axiosGet).toHaveBeenCalled();
    expect(String(axiosGet.mock.calls[0][0])).toContain('/v2/alarms');
  });
});
