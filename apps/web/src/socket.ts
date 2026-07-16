import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { getTenantId } from './api';

const WS_URL = import.meta.env.VITE_WS_URL ?? 'http://localhost:3000';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    const token = localStorage.getItem('ff_token');
    socket = io(`${WS_URL}/ws`, {
      query: { tenantId: getTenantId() },
      auth: { token },
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });
  }
  return socket;
}

/** Hook to subscribe to a Socket.io event */
export function useSocketEvent<T = unknown>(
  event: string,
  handler: (data: T) => void,
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const s = getSocket();
    const listener = (data: T) => handlerRef.current(data);
    s.on(event, listener);
    return () => { s.off(event, listener); };
  }, [event]);
}

/** Hook to get connection status */
export function useSocketStatus() {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const s = getSocket();
    setConnected(s.connected);

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);

    return () => {
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
    };
  }, []);

  return connected;
}
