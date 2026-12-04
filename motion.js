import {Quaternion, Vector3} from "three";

export function buildMotion(model, data) {
  const nodes = new Map();
  model.traverse((node) => {
    if (node.userData.name) nodes.set(node.userData.name, node);
    if (!nodes.has(node.name)) nodes.set(node.name, node);
  });
  const byteWidths = {position: 3, quaternion: 4, scale: 3};
  const tracks = data.tracks.map((track) => {
    const object = nodes.get(track.name);
    if (!object) throw new Error(`Cannot locate model part: ${track.name}`);
    for (const [key, width] of Object.entries(byteWidths)) {
      if (track[key] && track[key].length !== data.samples * width) {
        throw new Error(`Invalid ${key} samples for ${track.name}`);
      }
    }
    return {
      ...track,
      object,
      restPosition: object.position.clone(),
      restOrientation: object.quaternion.clone(),
      restScale: object.scale.clone(),
    };
  });
  const firstVector = new Vector3();
  const nextVector = new Vector3();
  const firstQuaternion = new Quaternion();
  const nextQuaternion = new Quaternion();

  function sampleVector(values, start, end, mix) {
    return firstVector.fromArray(values, start * 3).lerp(nextVector.fromArray(values, end * 3), mix);
  }

  return (progress) => {
    const frame = Math.min(1, Math.max(0, progress)) * (data.samples - 1);
    const start = Math.floor(frame);
    const end = Math.min(start + 1, data.samples - 1);
    const mix = frame - start;
    for (const track of tracks) {
      if (track.position) {
        track.object.position.copy(track.restPosition).add(sampleVector(track.position, start, end, mix));
      }
      if (track.quaternion) {
        firstQuaternion.fromArray(track.quaternion, start * 4).normalize();
        nextQuaternion.fromArray(track.quaternion, end * 4).normalize();
        track.object.quaternion.copy(track.restOrientation).multiply(firstQuaternion.slerp(nextQuaternion, mix));
      }
      if (track.scale) {
        track.object.scale.copy(track.restScale).multiply(sampleVector(track.scale, start, end, mix));
      }
    }
  };
}
