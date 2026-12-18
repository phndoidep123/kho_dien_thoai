"""WebSocket: khách nhận vị trí shipper realtime. /ws/shipper và /ws/admin/alerts là khung cho tuần 8 và tuần 9."""
import jwt
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query
from starlette.concurrency import run_in_threadpool
from .. import models
from ..database import SessionLocal
from ..security import decode_token
from ..ws_manager import manager, tracking_room, ADMIN_ROOM

router = APIRouter()


def _auth(token: str):
    """Trả về (user_id, role) hoặc None. Token truyền qua ?token=<JWT> khi handshake."""
    try:
        d = decode_token(token, "access")
        return int(d["sub"]), d["role"]
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def _can_view_order(order_id: int, uid: int, role: str) -> bool:
    with SessionLocal() as db:
        o = db.get(models.Order, order_id)
        return bool(o) and (role == "admin" or o.customer_id == uid or o.shipper_id == uid)


def _save_point(order_id: int, shipper_id: int, lat: float, lng: float):
    with SessionLocal() as db:
        db.add(models.ShipmentTracking(order_id=order_id, shipper_id=shipper_id, lat=lat, lng=lng))
        db.commit()


def _mark_delivered(order_id: int):
    with SessionLocal() as db:
        o = db.get(models.Order, order_id)
        if o:
            o.status = "DELIVERED"
            db.commit()


@router.websocket("/ws/tracking/{order_id}")
async def ws_tracking(ws: WebSocket, order_id: int, token: str = Query("")):
    auth = _auth(token)
    if not auth or not await run_in_threadpool(_can_view_order, order_id, *auth):
        await ws.close(code=4401); return
    room = tracking_room(order_id)
    await manager.connect(room, ws)
    try:
        while True:                       # khách chỉ nhận; đọc để giữ kết nối và trả ping
            msg = await ws.receive_text()
            if msg == "ping":
                await ws.send_text("pong")
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(room, ws)


@router.websocket("/ws/shipper/{order_id}")
async def ws_shipper(ws: WebSocket, order_id: int, token: str = Query("")):
    auth = _auth(token)
    if not auth or auth[1] != "shipper" or not await run_in_threadpool(_can_view_order, order_id, *auth):
        await ws.close(code=4403); return
    uid = auth[0]
    await ws.accept()
    try:
        while True:
            data = await ws.receive_json()          # {lat, lng, ts} hoặc {status: "DELIVERED"}
            if data.get("status") == "DELIVERED":
                await run_in_threadpool(_mark_delivered, order_id)
                await manager.broadcast(tracking_room(order_id), {"type": "STATUS", "status": "DELIVERED"})
                break
            lat, lng = float(data["lat"]), float(data["lng"])
            await run_in_threadpool(_save_point, order_id, uid, lat, lng)
            await manager.broadcast(tracking_room(order_id), {"type": "POSITION", "lat": lat, "lng": lng,
                                                              "ts": data.get("ts")})
    except (WebSocketDisconnect, KeyError, ValueError):
        pass


@router.websocket("/ws/admin/alerts")
async def ws_admin_alerts(ws: WebSocket, token: str = Query("")):
    auth = _auth(token)
    if not auth or auth[1] != "admin":
        await ws.close(code=4403); return
    await manager.connect(ADMIN_ROOM, ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        manager.disconnect(ADMIN_ROOM, ws)
