import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

/**
 * WebSocket gateway for real-time workflow execution updates.
 * Clients join a room keyed by tenantId to receive only their events.
 */
@WebSocketGateway({
  cors: { origin: '*' },
  namespace: '/ws',
})
export class EventsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  handleConnection(client: Socket) {
    const tenantId = client.handshake.query['tenantId'] as string;
    if (tenantId) {
      client.join(`tenant:${tenantId}`);
    }
    console.log(`Client connected: ${client.id} (tenant: ${tenantId ?? 'none'})`);
  }

  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
  }

  /** Emit a run status update to all clients in the tenant room */
  emitRunUpdate(tenantId: string, runId: string, data: Record<string, unknown>) {
    this.server.to(`tenant:${tenantId}`).emit('run:update', {
      runId,
      ...data,
      timestamp: new Date().toISOString(),
    });
  }

  /** Emit a step status update */
  emitStepUpdate(
    tenantId: string,
    runId: string,
    stepId: string,
    data: Record<string, unknown>,
  ) {
    this.server.to(`tenant:${tenantId}`).emit('step:update', {
      runId,
      stepId,
      ...data,
      timestamp: new Date().toISOString(),
    });
  }
}
