"""Solve a camera from points matched between a screenshot and the model (robot axes, inches).
  uv run --with numpy --with scipy python solve_cam.py   ->  writes ranger_cams.json"""
import json
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares
from scipy.spatial.transform import Rotation

HERE = Path(__file__).parent
SHOTS = {
    # Screenshot #1, 10.04.36 AM: three-quarter view of the brain side.
    "three": dict(size=(1598, 1220), focal=4000, points=[
        ((-4.9, 6.5, 9.23), (1000, 651)), ((-8.8, 6.5, 9.23), (1141, 650)),       # brain, outer face
        ((-4.9, 6.5, 3.73), (1000, 897)), ((-8.8, 6.5, 3.73), (1141, 885)),
        ((1.7, 6.77, 2.375), (705, 1030)), ((-12.3, 6.77, 2.375), (1295, 945)),   # near outer rail
        ((1.7, 6.77, 1.375), (705, 1075)), ((-12.3, 6.77, 1.375), (1295, 987)),
        ((-3.9, -1.85, 17.85), (770, 185)),                                       # far pulley
        ((3.28, -3.25, 14.63), (425, 360)), ((1.72, -3.25, 13.57), (495, 397)),   # far 60T and 36T
        ((3.28, 3.25, 14.63), (580, 465)),                                        # near 60T
    ]),
}


def blender(p):
    a, s, z = p
    return np.array([s, -a, z])


def project(x, X, size, free_centre):
    rv, C, f = x[:3], x[3:6], x[6]
    cx, cy = (x[7], x[8]) if free_centre else (size[0] / 2, size[1] / 2)
    R = Rotation.from_rotvec(rv).as_matrix()      # world -> camera
    Pc = (X - C) @ R.T
    return np.stack([cx + f * Pc[:, 0] / -Pc[:, 2], cy - f * Pc[:, 1] / -Pc[:, 2]], 1)


def solve(shot):
    X = np.array([blender(p) for p, _ in shot["points"]])
    U = np.array([u for _, u in shot["points"]], float)
    W, H = shot["size"]
    best = None
    # Start from a ring of guesses above the floor, looking at the robot's middle. The image centre stays fixed:
    # the screenshots are whole Fusion canvases, and freeing it lets the solve slide into nonsense.
    for az in range(0, 360, 45):
        for el in (20, 40):
            d = shot.get("focal", 2400) / 40
            C = np.array([d * np.cos(np.radians(el)) * np.cos(np.radians(az)), d * np.cos(np.radians(el)) * np.sin(np.radians(az)), d * np.sin(np.radians(el)) + 6])
            look = np.array([0, 5, 7]) - C
            z = -look / np.linalg.norm(look)
            xax = np.cross([0, 0, 1], z); xax /= np.linalg.norm(xax)
            y = np.cross(z, xax)
            x0 = np.r_[Rotation.from_matrix(np.stack([xax, y, z])).as_rotvec(), C, 1800.0]
            lo = [-np.inf] * 3 + [-np.inf, -np.inf, 1.0, 200]
            hi = [np.inf] * 7
            f = shot.get("focal")
            if f:      # the points alone can't tell perspective from distance well; fix the focal length when told
                x0 = np.r_[x0[:6]]
                r = least_squares(lambda q: (project(np.r_[q, f], X, shot["size"], False) - U).ravel(), x0)
                r.x = np.r_[r.x, f]
            else:
                r = least_squares(lambda q: (project(q, X, shot["size"], False) - U).ravel(), x0, bounds=(lo, hi))
            err = np.sqrt(np.mean(r.fun ** 2))
            if best is None or err < best[0]:
                best = (err, r.x, False)
    err, x, free = best
    res = project(x, X, shot["size"], free) - U
    R = Rotation.from_rotvec(x[:3]).as_matrix()
    M = np.eye(4); M[:3, :3] = R.T; M[:3, 3] = x[3:6]
    cx, cy = (x[7], x[8]) if free else (W / 2, H / 2)
    print(f"rms {err:.1f}px  worst {np.abs(res).max():.1f}px  focal {x[6]:.0f}px  centre ({cx:.0f}, {cy:.0f})  camera {np.round(x[3:6], 1)}")
    for (p, u), e in zip(shot["points"], res):
        print(f"   {p} -> {u}  off {np.round(e, 1)}")
    return dict(size=[W, H], lens=x[6] * 36 / W, shift=[(W / 2 - cx) / W, (cy - H / 2) / W], matrix=M.tolist())


if __name__ == "__main__":
    out = {k: solve(v) for k, v in SHOTS.items()}
    (HERE / "ranger_cams.json").write_text(json.dumps(out, indent=1))
