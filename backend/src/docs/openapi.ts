import { z } from 'zod';
import * as c from '@houseful/shared';

type Method = 'get' | 'post' | 'patch' | 'delete';
interface Op {
  summary: string;
  auth?: 'user' | 'admin';
  body?: z.ZodType;
  query?: z.ZodObject;
  response?: z.ZodType;
  status?: number;
  paged?: boolean;
  idempotent?: boolean;
  produces?: string;
}

const schema = (s: z.ZodType, io: 'input' | 'output') => {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(s, { io, unrepresentable: 'any' });
  return rest;
};

const ops: Record<string, Partial<Record<Method, Op>>> = {
  '/auth/register': {
    post: {
      summary: 'Create an account and start a session',
      body: c.registerBody,
      response: c.user,
      status: 201,
    },
  },
  '/auth/login': {
    post: { summary: 'Sign in (sets the session cookie)', body: c.loginBody, response: c.user },
  },
  '/auth/logout': { post: { summary: 'Sign out', status: 204 } },
  '/auth/session': { get: { summary: 'Current user, or null for guests', response: c.user.nullable() } },
  '/auth/me': {
    get: { summary: 'Current user', auth: 'user', response: c.user },
    patch: { summary: 'Update profile', auth: 'user', body: c.profileBody, response: c.user },
  },
  '/filters': { get: { summary: 'Categories and cities with upcoming events' } },
  '/events': {
    get: {
      summary: 'Search, filter and sort upcoming events',
      query: c.eventListQuery,
      response: z.array(c.eventSummary),
      paged: true,
    },
  },
  '/events/{slug}': {
    get: { summary: 'Event details with live tier availability', response: c.eventDetail },
  },
  '/events/{id}/seat-map': { get: { summary: 'Venue geometry and seats for an event', response: c.seatMap } },
  '/events/{id}/availability': {
    get: { summary: 'Held and booked seats (poll with If-None-Match)', response: c.availability },
  },
  '/holds': {
    post: {
      summary: 'Hold up to 6 seats atomically',
      auth: 'user',
      body: c.holdBody,
      response: c.hold,
      status: 201,
    },
  },
  '/holds/{id}': {
    get: { summary: 'Resume an active hold', auth: 'user', response: c.hold },
    delete: { summary: 'Release a hold', auth: 'user', status: 204 },
  },
  '/bookings': {
    post: {
      summary: 'Confirm a hold (simulated payment)',
      auth: 'user',
      body: c.confirmBody,
      response: c.booking,
      status: 201,
      idempotent: true,
    },
    get: {
      summary: 'My bookings',
      auth: 'user',
      query: c.bookingListQuery,
      response: z.array(c.booking),
      paged: true,
    },
  },
  '/bookings/{reference}': { get: { summary: 'One of my bookings', auth: 'user', response: c.booking } },
  '/bookings/{reference}/cancel': {
    post: { summary: 'Cancel up to 24 h before the event', auth: 'user', response: c.booking },
  },
  '/bookings/{reference}/ticket.pdf': {
    get: { summary: 'Download the ticket', auth: 'user', produces: 'application/pdf' },
  },
  '/bookings/{reference}/qr.svg': {
    get: { summary: 'Ticket QR code', auth: 'user', produces: 'image/svg+xml' },
  },
  '/admin/overview': {
    get: { summary: 'Sales, inventory, failures and activity', auth: 'admin', response: c.adminOverview },
  },
  '/admin/venues': {
    get: { summary: 'Venues with sections', auth: 'admin', response: z.array(c.adminVenue) },
    post: {
      summary: 'Create a venue and generate its seats',
      auth: 'admin',
      body: c.venueBody,
      response: c.adminVenue,
      status: 201,
    },
  },
  '/admin/events': {
    post: {
      summary: 'Create an event with tiers and seat inventory',
      auth: 'admin',
      body: c.eventBody,
      response: c.eventDetail,
      status: 201,
    },
  },
  '/admin/events/{slug}': {
    get: { summary: 'Event details including drafts', auth: 'admin', response: c.eventDetail },
  },
  '/admin/events/{id}': {
    patch: { summary: 'Change status, flags or prices', auth: 'admin', body: c.eventUpdateBody, status: 204 },
  },
  '/admin/bookings': {
    get: {
      summary: 'All bookings',
      auth: 'admin',
      query: c.adminBookingQuery,
      response: z.array(c.adminBookingRow),
      paged: true,
    },
  },
  '/admin/failures': {
    get: {
      summary: 'Failed holds and confirmations',
      auth: 'admin',
      query: c.adminListQuery,
      response: z.array(c.failureRow),
      paged: true,
    },
  },
  '/admin/notifications': {
    get: {
      summary: 'Notification outbox',
      auth: 'admin',
      query: c.adminListQuery,
      response: z.array(c.notificationRow),
      paged: true,
    },
  },
  '/admin/notifications/{id}/retry': {
    post: { summary: 'Retry a failed notification', auth: 'admin', status: 204 },
  },
  '/admin/monitoring': {
    get: {
      summary: 'Cloud and application metrics',
      auth: 'admin',
      query: c.monitoringQuery,
      response: c.monitoringOverview,
    },
  },
  '/admin/diagnostics': { get: { summary: 'Which instance answered this request', auth: 'admin' } },
};

export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [path, methods] of Object.entries(ops)) {
    paths[path] = {};
    for (const [method, op] of Object.entries(methods)) {
      const status = String(op.status ?? 200);
      const parameters = [
        ...[...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
          name,
          in: 'path',
          required: true,
          schema: { type: 'string' },
        })),
        ...Object.entries(
          (op.query && (schema(op.query, 'input').properties as Record<string, object>)) ?? {},
        ).map(([name, s]) => ({ name, in: 'query', schema: s })),
        ...(op.idempotent
          ? [
              {
                name: 'Idempotency-Key',
                in: 'header',
                required: true,
                schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$' },
              },
            ]
          : []),
        ...(method === 'get'
          ? []
          : [
              {
                name: 'X-CSRF-Token',
                in: 'header',
                required: true,
                schema: { type: 'string' },
                description: 'Must equal the hf_csrf cookie',
              },
            ]),
      ];
      const content = op.produces
        ? { [op.produces]: {} }
        : op.response
          ? {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: schema(op.response, 'output'),
                    ...(op.paged ? { meta: schema(c.paginationMeta, 'output') } : {}),
                  },
                },
              },
            }
          : undefined;
      paths[path][method] = {
        summary: op.summary,
        ...(op.auth ? { security: [{ session: [] }], 'x-role': op.auth === 'admin' ? 'ADMIN' : 'USER' } : {}),
        parameters,
        ...(op.body
          ? {
              requestBody: {
                required: true,
                content: { 'application/json': { schema: schema(op.body, 'input') } },
              },
            }
          : {}),
        responses: {
          [status]: { description: 'Success', ...(content ? { content } : {}) },
          default: {
            description: 'Error',
            content: { 'application/json': { schema: schema(c.apiError, 'output') } },
          },
        },
      };
    }
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Houseful Ticket Booking API',
      version: '1.0.0',
      description:
        'All amounts are integer paise. Errors use { error: { code, message, requestId, details } }.',
    },
    servers: [{ url: '/api' }],
    components: { securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'hf_session' } } },
    paths,
  };
}
