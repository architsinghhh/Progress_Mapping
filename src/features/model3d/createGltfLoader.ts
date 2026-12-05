import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'

/** Google-hosted Draco wasm (matches three.js examples). */
const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/'

let sharedDraco: DRACOLoader | null = null

function getDracoLoader(): DRACOLoader {
  if (!sharedDraco) {
    sharedDraco = new DRACOLoader()
    sharedDraco.setDecoderPath(DRACO_DECODER_PATH)
  }
  return sharedDraco
}

/** GLTFLoader with Draco support for compressed site GLBs. */
export function createGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader()
  loader.setDRACOLoader(getDracoLoader())
  return loader
}
