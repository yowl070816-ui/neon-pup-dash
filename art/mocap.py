"""Reads the motion capture of a real skateboarder, for moves.py to give to Wonton.

The recordings are subject 134 of the Carnegie Mellon University Motion Capture Database (mocap.cs.cmu.edu, created with
funding from NSF EIA-0196217), free for any use, in Bruce Hahne's BVH conversion. They are not in this repository: put
134_01.bvh ... 134_15.bvh in a folder and name it in MOCAP_DIR, or leave it next to the repository, called mocap.
"""
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
FOLDER = os.environ.get('MOCAP_DIR', os.path.join(os.path.dirname(os.path.dirname(HERE)), 'mocap'))
RATE = 120
INCH = 0.0254 / 0.45  # the database's unit of length, in metres
TO_OURS = np.array([[-1.0, 0, 0], [0, 0, 1], [0, 1, 0]])  # theirs: x left, y up, z ahead


def spin(axis, degrees):
    """Rotations about one axis for a whole column of angles."""
    a = np.radians(degrees)
    c, s, out = np.cos(a), np.sin(a), np.zeros((len(a), 3, 3))
    i, j, k = {'X': (0, 1, 2), 'Y': (1, 2, 0), 'Z': (2, 0, 1)}[axis]
    out[:, i, i], out[:, j, j], out[:, k, k], out[:, j, k], out[:, k, j] = 1, c, c, -s, s
    return out


class Take:
    """One recording: R[name] and X[name] are the joints' world rotations and places, frame by frame, in our axes."""

    def __init__(self, name):
        with open(os.path.join(FOLDER, name + '.bvh')) as file:
            head, motion = file.read().split('MOTION')
        data = np.array([line.split() for line in motion.strip().splitlines()[2:]], float)[1:]  # the first is a T-pose
        joints, stack, at = [], [], 0
        for line in head.splitlines():
            words = line.split()
            if not words:
                continue
            if words[0] in ('ROOT', 'JOINT', 'End'):
                parent = stack[-1]['name'] if stack else None
                stack.append(dict(name=words[1] if words[0] != 'End' else parent + 'End', parent=parent, channels=[], first=0))
                joints.append(stack[-1])
            elif words[0] == 'OFFSET':
                stack[-1]['offset'] = np.array(words[1:], float)
            elif words[0] == 'CHANNELS':
                stack[-1].update(channels=words[2:], first=at)
                at += len(words) - 2
            elif words[0] == '}':
                stack.pop()
        self.frames = len(data)
        self.seconds = self.frames / RATE
        R, X = {}, {}
        for joint in joints:
            turn = np.repeat(np.eye(3)[None], self.frames, 0)
            place = np.repeat(joint['offset'][None], self.frames, 0)
            for i, channel in enumerate(joint['channels']):
                column = data[:, joint['first'] + i]
                if channel.endswith('position'):
                    place[:, 'XYZ'.index(channel[0])] = column
                else:
                    turn = turn @ spin(channel[0], column)
            parent = joint['parent']
            R[joint['name']] = turn if parent is None else R[parent] @ turn
            X[joint['name']] = place if parent is None else X[parent] + np.einsum('nij,nj->ni', R[parent], place)
        self.R = {name: TO_OURS @ r @ TO_OURS.T for name, r in R.items()}
        self.X = {name: x @ TO_OURS.T * INCH for name, x in X.items()}


# ---- what the skater does, told as differences from how he stands when he just rolls along ----

BODY = dict(hips='Hips', spine='Spine', chest='Spine1', neck='Neck1', head='Head')
LEGS, ARMS = 0.42, 0.95  # Wonton's, against a grown man's


def rotvec(m):
    """Rotations (n, 3, 3) as axis times angle in radians, which can be scaled and added while they are small."""
    angle = np.arccos(np.clip((np.trace(m, axis1=1, axis2=2) - 1) / 2, -1, 1))
    axis = np.stack([m[:, 2, 1] - m[:, 1, 2], m[:, 0, 2] - m[:, 2, 0], m[:, 1, 0] - m[:, 0, 1]], axis=1)
    return axis * (angle / np.maximum(2 * np.sin(angle), 1e-6))[:, None]


def rotation(v):
    angle = np.linalg.norm(v)
    if angle < 1e-8:
        return np.eye(3)
    x, y, z = v / angle
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def smooth(values, frames):
    """A gaussian blur along time that keeps the slope at both ends."""
    n = int(frames * 3)
    w = np.exp(-0.5 * (np.arange(-n, n + 1) / frames) ** 2)
    v = values.reshape(len(values), -1)
    v = np.concatenate([2 * v[0] - v[n:0:-1], v, 2 * v[-1] - v[-2:-n - 2:-1]])
    return np.stack([np.convolve(c, w / w.sum(), 'valid') for c in v.T], axis=1).reshape(values.shape)


class Skater:
    """He rides with his right foot ahead and Wonton with his left, so everything is seen in a mirror."""
    quiet = None

    def __init__(self, name, standing=False):
        take = Take(name)
        flip = np.array([-1.0, 1, 1])
        other = lambda n: n.replace('Left', '~').replace('Right', 'Left').replace('~', 'Right')
        X = {other(n): smooth(x * flip, 2) for n, x in take.X.items()}
        R = {other(n): r * np.outer(flip, flip) for n, r in take.R.items()}
        front, rear = X['LeftFoot'], X['RightFoot']
        if standing:
            way = np.repeat(R['Hips'][:, :2, 1].mean(0)[None], take.frames, 0)
        else:
            way = smooth(np.gradient(smooth(front[:, :2], 10), axis=0), 24)
        way = way / np.linalg.norm(way, axis=1, keepdims=True)
        T = np.zeros((take.frames, 3, 3))
        T[:, 0, 0], T[:, 0, 1], T[:, 1, 0], T[:, 1, 1], T[:, 2, 2] = way[:, 1], -way[:, 0], way[:, 0], way[:, 1], 1
        level = lambda v: np.einsum('nij,nj->ni', T, v)
        self.seconds = take.seconds
        self.turns = {bone: T @ R[n] for bone, n in BODY.items()}
        self.turns['foot'] = T @ R['RightFoot']
        self.places = dict(
            hips=level(X['Hips'] - front) * LEGS, foot=level(rear - front) * LEGS,
            hop=level(X['Hips'] - (front + rear) / 2) * LEGS,
            arm=level(X['LeftHand'] - X['LeftArm']) * ARMS, carry=level(X['RightHand'] - X['RightArm']) * ARMS,
            elbow=level(X['LeftForeArm'] - (X['LeftHand'] + X['LeftArm']) / 2) * ARMS,
        )
        quiet = Skater.quiet
        if quiet is None or standing:
            a, b = (int(1.72 * RATE), take.frames) if not standing else (int(2.2 * RATE), take.frames)
            middle = {}
            for k, r in self.turns.items():
                u, _s, v = np.linalg.svd(r[a:b].mean(0))
                middle[k] = u @ v
            quiet = middle, {k: x[a:b].mean(0) for k, x in self.places.items()}
            if not standing:
                Skater.quiet = quiet
        self.moves = {k: smooth(rotvec(r @ quiet[0][k].T), 2) for k, r in self.turns.items()}
        for bone, share in dict(hips=0.6, spine=0.55, chest=0.5, neck=0.5, head=0.6).items():
            self.moves[bone][:, 2] *= share  # a man may turn his back on the way ahead; with a tray of soup Wonton may not
        self.moves.update({k + '_at': x - quiet[1][k] for k, x in self.places.items()})

    def at(self, t):
        f = min(max(t * RATE, 0), len(self.moves['hips']) - 1.001)
        i, k = int(f), f - int(f)
        return {n: v[i] * (1 - k) + v[i + 1] * k for n, v in self.moves.items()}


_loaded = {}


def real(name, t, share=1.0):
    """What he does at that moment of a recording, times `share`."""
    if name not in _loaded:
        if not _loaded and name != '134_02':
            real('134_02', 0)  # the one with the quiet ride in it
        _loaded[name] = Skater(name, standing=name.startswith('141'))
    return {n: v * share for n, v in _loaded[name].at(t).items()}


def mix(a, b, k):
    return {n: a[n] * (1 - k) + b[n] * k for n in a}


def facing(a, degrees):
    """The same differences for someone who stands turned that much further to the left."""
    c, s = np.cos(np.radians(degrees)), np.sin(np.radians(degrees))
    turn = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.0]])
    return {n: turn @ v for n, v in a.items()}


def medley(t, parts, fade=0.35):
    """Pieces of recordings that run into each other, round and round. parts: (take, from, to, seconds it lasts)."""
    whole = sum(p[3] - fade for p in parts)
    t, start, total, out = t % whole, 0.0, 0.0, None
    for take, a, b, seconds in parts:
        for turn in (t, t + whole):
            u = turn - start
            if 0 <= u < seconds:
                w = min(1.0, u / fade, (seconds - u) / fade)
                w = max(w * w * (3 - 2 * w), 1e-6)
                now = real(take, a + (b - a) * u / seconds, w)
                out = now if out is None else {n: out[n] + now[n] for n in now}
                total += w
        start += seconds - fade
    return {n: v / total for n, v in out.items()}


def length(parts, fade=0.35):
    return sum(p[3] - fade for p in parts)
