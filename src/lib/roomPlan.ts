/**
 * Plan of the furnished guest room and its bathroom (the third room of the north wing, ground floor). Metres, in wing coordinates:
 * u runs along the wing, v from the outside wall (v = 0) to the door wall (v = room depth). The 3D model is built from these numbers, and a test checks
 * them: nothing stands inside anything else, nothing stands against the window or curtains, and the doors and the walkways stay clear.
 */
import type { HotelDims, Rect } from "./hotelLayout";

export type R2 = [number, number];
export interface Piece { id: string; u: R2; v: R2; h: R2 }

export interface RoomPlan {
  u0: number; u1: number; ua: number; ub: number; back: number; rd: number; bx0: number; bv0: number;
  bedroom: { u: R2; v: R2 }; hall: { u: R2; v: R2 }; bath: { u: R2; v: R2 };
  /** the opening of the guest-room door in the door wall, and the opening of the bathroom door in the bathroom's west wall */
  door: { u: R2 }; bathDoor: { v: R2 };
  /** things that stand on the floor or hang on a wall with a footprint */
  pieces: Piece[];
  /** places that must stay empty: the window and curtains, the way in from the door, the doors' own space */
  clear: Piece[];
}

export function guestRoomPlan(r: Rect, dims: HotelDims): RoomPlan {
  const u0 = r.x, u1 = r.x + r.w, ua = u0 + 0.15, ub = u1 - 0.15, back = dims.back_wall_m, rd = dims.room_depth_m;
  const bx0 = u0 + 1.75, bv0 = 3.9, dA = u0 + 0.12 * r.w, dB = dA + 1.0;
  const P = (id: string, u: R2, v: R2, h: R2 = [0, 1]): Piece => ({ id, u, v, h });
  // the bathroom is lined with 3 cm of tadelakt: its usable inside is the room less that lining
  const bin: { u: R2; v: R2 } = { u: [bx0 + 0.03, ub - 0.03], v: [bv0 + 0.03, rd - 0.03] };
  const bathDoor: R2 = [4.66, 5.45];
  const pieces: Piece[] = [
    // bedroom: the bed with its head on the east wall, a nightstand each side, a bench at its foot, a television on a console, a desk at the window
    P("bed", [ub - 2.12, ub - 0.12], [1.37, 3.17], [0, 0.62]),
    P("nightstand-a", [ub - 0.42, ub - 0.02], [0.87, 1.32], [0, 0.5]),
    P("nightstand-b", [ub - 0.42, ub - 0.02], [3.22, 3.67], [0, 0.5]),
    P("bench", [ub - 2.62, ub - 2.2], [1.65, 2.89], [0, 0.46]),
    P("tv-console", [ua, ua + 0.42], [2.0, 3.3], [0, 0.55]),
    P("desk", [ua + 0.15, ua + 1.35], [0.8, 1.38], [0, 0.76]),
    P("desk-chair", [ua + 0.5, ua + 1.0], [1.43, 1.93], [0, 0.9]),
    // entrance hall: a wardrobe on the west wall
    P("wardrobe", [ua, ua + 0.58], [3.95, 4.95], [0, 2.3]),
    // bathroom: freestanding tub along the north wall with its filler and a glass screen, a wall-hung toilet on the east wall, a vanity on the south wall
    P("tub", [bx0 + 0.19, bx0 + 1.89], [3.98, 4.66], [0, 0.58]),
    P("tub-filler", [bin.u[0] + 0.045, bin.u[0] + 0.085], [4.3, 4.34], [0, 0.9]),
    P("shower-screen", [bx0 + 0.99, bx0 + 1.89], [4.7, 4.74], [0, 2.0]),
    P("toilet", [ub - 0.67, ub - 0.05], [5.245, 5.655], [0.0, 0.5]),
    P("vanity", [bx0 + 0.41, bx0 + 1.26], [5.49, rd - 0.03], [0, 0.88]),
    P("towel-ladder", [ub - 0.11, ub - 0.03], [4.1, 4.55], [0.5, 1.9]),
  ];
  const clear: Piece[] = [
    P("window and curtains", [ua, ub], [back, back + 0.32], [0, 3]),
    P("walk from the door", [dA + 0.3, dB], [bv0, rd], [0, 2]),
    P("in front of the door", [dA, dB], [5.0, rd], [0, 2]),
    P("inside the bathroom door", [bin.u[0], bin.u[0] + 0.78], bathDoor, [0, 2]),
    P("aisle in the bathroom", [bin.u[0] + 0.78, ub - 0.67 - 0.05], [4.78, 5.45], [0, 2]),
  ];
  return {
    u0, u1, ua, ub, back, rd, bx0, bv0,
    bedroom: { u: [ua, ub], v: [back, bv0 - 0.12] }, hall: { u: [ua, bx0 - 0.12], v: [bv0, rd] }, bath: bin,
    door: { u: [dA, dB] }, bathDoor: { v: bathDoor }, pieces, clear,
  };
}
