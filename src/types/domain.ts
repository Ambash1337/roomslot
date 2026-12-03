export type EquipmentTag =
  | "projector"
  | "whiteboard"
  | "vcs"
  | "computers"
  | "microphone";

export interface Room {
  id: number;
  code: string;
  name: string;
  building: string;
  floor: number;
  capacity: number;
  equipment: EquipmentTag[];
  isActive: boolean;
}

export interface Booking {
  id: number;
  roomId: number;
  roomCode?: string;
  roomName?: string;
  title: string;
  organizerName: string;
  organizerContact: string;
  attendeesCount: number;
  startAt: string;
  endAt: string;
  status: "confirmed" | "canceled";
  source: "manual" | "ai";
  createdAt: string;
}

export interface BookingPayload {
  roomId: number;
  title: string;
  organizerName: string;
  organizerContact: string;
  attendeesCount: number;
  startAt: string;
  endAt: string;
  source: "manual" | "ai";
}

export interface AiParseResult {
  provider: "ollama" | "cloud" | "cache" | "mock";
  latencyMs: number;
  parsed: {
    date: string;
    startTime: string;
    endTime: string;
    attendeesCount: number | null;
    equipment: EquipmentTag[];
    assumptions: string[];
  };
  recommendedRoom: Room | null;
}
