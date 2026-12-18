"""Giả lập shipper gửi GPS qua WebSocket (để demo bản đồ realtime phía khách hàng).
Dùng: python scripts/simulate_shipper.py <order_id> [email] [password]   (cần: pip install requests websockets)"""
import asyncio, json, sys, time, urllib.request
import websockets

API = "http://localhost:8000"
order_id = int(sys.argv[1]); email = sys.argv[2] if len(sys.argv) > 2 else "ship@kho.vn"
pw = sys.argv[3] if len(sys.argv) > 3 else "ship123"
req = urllib.request.Request(f"{API}/api/auth/login", data=json.dumps({"email": email, "password": pw}).encode(),
                             headers={"Content-Type": "application/json"})
token = json.load(urllib.request.urlopen(req))["access_token"]
route = [(10.7520 - i * 0.0012, 106.6900 - i * 0.0009) for i in range(12)]


async def main():
    async with websockets.connect(f"ws://localhost:8000/ws/shipper/{order_id}?token={token}") as ws:
        for lat, lng in route:
            await ws.send(json.dumps({"lat": lat, "lng": lng, "ts": time.time()}))
            print("gửi", lat, lng); await asyncio.sleep(5)       # mỗi 5 giây như sơ đồ T3.10
        await ws.send(json.dumps({"status": "DELIVERED"}))

asyncio.run(main())
