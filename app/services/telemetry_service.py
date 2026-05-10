"""
Telemetry service: tries MAVLink/MAVSDK connection.
Falls back to a clearly-labelled SIMULATION mode if no FC is found.
"""
import asyncio
import time
import math
from dataclasses import dataclass, asdict
from typing import Optional


@dataclass
class TelemetryData:
    # Connection
    connected:           bool  = False
    source:              str   = "NONE"   # "MAVSDK" | "PYMAVLINK" | "SIMULATION"
    # Attitude
    pitch_deg:           float = 0.0
    roll_deg:            float = 0.0
    heading_deg:         float = 0.0
    # Position
    altitude_m:          float = 0.0
    vertical_speed_ms:   float = 0.0
    ground_speed_ms:     float = 0.0
    home_distance_m:     float = 0.0
    latitude:            float = 0.0
    longitude:           float = 0.0
    # Power
    battery_pct:         float = 0.0
    battery_voltage_v:   float = 0.0
    # GPS
    gps_fix:             str   = "NO FIX"
    satellites:          int   = 0
    signal_strength:     int   = 0
    # Flight
    flight_time_s:       int   = 0
    flight_mode:         str   = "UNKNOWN"
    armed:               bool  = False


# Global shared state — WebSocket reads this
current_telemetry = TelemetryData()
_start_time = time.time()


async def start_mavsdk_connection(connection_string: str = "udp://:14550"):
    """Try MAVSDK async connection (PX4/ArduPilot via UDP)."""
    global current_telemetry
    try:
        from mavsdk import System
        drone = System()
        await asyncio.wait_for(
            drone.connect(system_address=connection_string), timeout=5.0
        )
        async for state in drone.core.connection_state():
            if state.is_connected:
                current_telemetry.connected = True
                current_telemetry.source    = "MAVSDK"
                print(f"[TELEMETRY] MAVSDK connected via {connection_string}")
                break
        # Start all telemetry subscriptions concurrently
        await asyncio.gather(
            _subscribe_attitude(drone),
            _subscribe_position(drone),
            _subscribe_battery(drone),
            _subscribe_gps(drone),
            _subscribe_flight_mode(drone),
            return_exceptions=True,
        )
    except Exception as e:
        print(f"[TELEMETRY] MAVSDK failed: {e}")
        raise


async def _subscribe_attitude(drone):
    async for att in drone.telemetry.attitude_euler():
        current_telemetry.pitch_deg   = round(att.pitch_deg, 2)
        current_telemetry.roll_deg    = round(att.roll_deg,  2)
        current_telemetry.heading_deg = round(att.yaw_deg % 360, 1)


async def _subscribe_position(drone):
    async for pos in drone.telemetry.position():
        current_telemetry.altitude_m    = round(pos.relative_altitude_m, 2)
        current_telemetry.latitude      = pos.latitude_deg
        current_telemetry.longitude     = pos.longitude_deg


async def _subscribe_battery(drone):
    async for bat in drone.telemetry.battery():
        current_telemetry.battery_pct       = round(bat.remaining_percent * 100, 1)
        current_telemetry.battery_voltage_v = round(bat.voltage_v, 2)


async def _subscribe_gps(drone):
    async for gps in drone.telemetry.gps_info():
        fix_map = {0: "NO FIX", 1: "NO FIX", 2: "2D", 3: "3D", 4: "3D+DGPS", 5: "RTK"}
        current_telemetry.gps_fix    = fix_map.get(gps.fix_type.value, "?")
        current_telemetry.satellites = gps.num_satellites


async def _subscribe_flight_mode(drone):
    async for mode in drone.telemetry.flight_mode():
        current_telemetry.flight_mode = mode.name


async def start_pymavlink_connection(
    port: str = "/dev/ttyUSB0", baud: int = 57600
):
    """Try pymavlink serial connection (Pixhawk via USB)."""
    global current_telemetry
    try:
        from pymavlink import mavutil
        import serial.tools.list_ports

        # Auto-detect USB port if default doesn't exist
        ports = [p.device for p in serial.tools.list_ports.comports()]
        candidates = [p for p in ports if any(
            k in p for k in ["ttyUSB", "ttyACM", "COM"])]
        actual_port = candidates[0] if candidates else port

        master = mavutil.mavlink_connection(actual_port, baud=baud)
        master.wait_heartbeat(timeout=5)
        current_telemetry.connected = True
        current_telemetry.source    = "PYMAVLINK"
        print(f"[TELEMETRY] PyMAVLink connected on {actual_port}")

        while True:
            msg = master.recv_match(blocking=True, timeout=1.0)
            if msg is None:
                continue
            t = msg.get_type()
            if t == "ATTITUDE":
                current_telemetry.pitch_deg   = round(math.degrees(msg.pitch), 2)
                current_telemetry.roll_deg    = round(math.degrees(msg.roll),  2)
                current_telemetry.heading_deg = round(math.degrees(msg.yaw) % 360, 1)
            elif t == "GLOBAL_POSITION_INT":
                current_telemetry.altitude_m        = round(msg.relative_alt / 1000, 2)
                current_telemetry.latitude           = msg.lat / 1e7
                current_telemetry.longitude          = msg.lon / 1e7
                current_telemetry.vertical_speed_ms  = round(msg.vz / -100, 2)
                current_telemetry.ground_speed_ms    = round(
                    (msg.vx**2 + msg.vy**2)**0.5 / 100, 2)
            elif t == "SYS_STATUS":
                current_telemetry.battery_pct       = round(msg.battery_remaining, 1)
                current_telemetry.battery_voltage_v = round(msg.voltage_battery / 1000, 2)
            elif t == "GPS_RAW_INT":
                fix_map = {0: "NO FIX", 1: "NO FIX", 2: "2D", 3: "3D", 4: "3D+DGPS", 5: "RTK"}
                current_telemetry.gps_fix    = fix_map.get(msg.fix_type, "?")
                current_telemetry.satellites = msg.satellites_visible
            elif t == "HEARTBEAT":
                base_modes = {0: "MANUAL", 3: "AUTO", 4: "GUIDED", 6: "RTL", 9: "LAND"}
                current_telemetry.flight_mode = base_modes.get(
                    msg.custom_mode, f"MODE_{msg.custom_mode}")
                current_telemetry.armed = bool(msg.base_mode & 0x80)
            await asyncio.sleep(0)   # yield to event loop
    except Exception as e:
        print(f"[TELEMETRY] PyMAVLink failed: {e}")
        raise


def run_simulation():
    """Called when NO real connection is available. Clearly labelled."""
    global current_telemetry
    # Simulation is clearly marked — frontend shows "SIM MODE" badge
    current_telemetry.connected = True
    current_telemetry.source    = "SIMULATION"


async def telemetry_loop():
    """
    Connection priority:
      1. MAVSDK via UDP :14550  (PX4/ArduPilot SITL or real drone UDP)
      2. PyMAVLink via USB serial
      3. Simulation mode (clearly labelled)
    """
    global current_telemetry, _start_time
    _start_time = time.time()

    # Try MAVSDK UDP
    try:
        await start_mavsdk_connection("udp://:14550")
        return  # stays in MAVSDK loop
    except Exception:
        pass
    except SystemExit:
        pass

    # Try PyMAVLink serial
    try:
        await start_pymavlink_connection()
        return
    except Exception:
        pass

    # Fall back to simulation
    print("[TELEMETRY] No drone found — running in SIMULATION mode")
    run_simulation()

    # Simulation update loop
    t = 0.0
    while True:
        t += 0.2
        elapsed = int(time.time() - _start_time)
        current_telemetry.pitch_deg          = round(math.sin(t * 0.5) * 8, 2)
        current_telemetry.roll_deg           = round(math.cos(t * 0.3) * 12, 2)
        current_telemetry.heading_deg        = round((t * 3) % 360, 1)
        current_telemetry.altitude_m         = round(45 + math.sin(t * 0.1) * 8, 2)
        current_telemetry.vertical_speed_ms  = round(math.sin(t * 0.2) * 0.5, 2)
        current_telemetry.ground_speed_ms    = round(4.2 + math.sin(t) * 0.8, 2)
        current_telemetry.home_distance_m    = round(234 + math.sin(t * 0.05) * 20, 1)
        current_telemetry.battery_pct        = max(0.0, 82.0 - elapsed / 60)
        current_telemetry.battery_voltage_v  = round(22.4 - elapsed / 600, 2)
        current_telemetry.gps_fix            = "3D"
        current_telemetry.satellites         = 14
        current_telemetry.latitude           = 19.076
        current_telemetry.longitude          = 72.877
        current_telemetry.signal_strength    = 91
        current_telemetry.flight_time_s      = elapsed
        current_telemetry.flight_mode        = "SIMULATION"
        current_telemetry.armed              = False
        await asyncio.sleep(0.2)
