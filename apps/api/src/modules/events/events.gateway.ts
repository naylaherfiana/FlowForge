import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';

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

  constructor(private readonly jwtService: JwtService) {}

  async handleConnection(client: Socket) {
    const auth = client.handshake.auth;
    const token = auth?.token as string;
    const requestedTenantId = client.handshake.query['tenantId'] as string;

    if (!token || !requestedTenantId) {
      console.log(`Client connection rejected: Missing token or tenantId (${client.id})`);
      client.disconnect();
      return;
    }

    try {
      const payload = await this.jwtService.verifyAsync(token);
      if (payload.tenantId !== requestedTenantId) {
        console.log(`Client connection rejected: tenant mismatch (${client.id})`);
        client.disconnect();
        return;
      }
      
      client.join(`tenant:${requestedTenantId}`);
      console.log(`Client connected: ${client.id} (tenant: ${requestedTenantId})`);
    } catch (err) {
      console.log(`Client connection rejected: invalid token (${client.id})`);
      client.disconnect();
    }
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
