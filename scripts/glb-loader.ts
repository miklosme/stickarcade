// Bun has no DOM image loader. Decode the Octopus's embedded pupil mask for the pose
// tests and animation baker. Browsers load the original GLB with Three's normal loader.
import { PNG } from 'pngjs';
import { DataTexture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function glbLoader() {
  return new GLTFLoader().register((parser) => ({
    name: 'embedded-png',
    loadTexture(index) {
      const image = parser.json.images[parser.json.textures[index].source];
      if (image?.mimeType !== 'image/png' || image.bufferView == null) return null;
      return parser.getDependency('bufferView', image.bufferView).then((bytes: ArrayBuffer) => {
        // Some exporters include the buffer view's alignment padding after IEND.
        const png = Buffer.from(bytes);
        const { data, width, height } = PNG.sync.read(png.subarray(0, png.lastIndexOf('IEND') + 8));
        return new DataTexture(data, width, height);
      });
    },
  }));
}
