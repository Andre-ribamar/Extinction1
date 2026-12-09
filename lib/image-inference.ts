import { readFile } from 'node:fs/promises';
import { load, type MobileNet } from '@tensorflow-models/mobilenet';
import * as tf from '@tensorflow/tfjs';
import sharp from 'sharp';
import type { ImageInference } from './catalog';

export const IMAGE_MODEL_ID = 'mobilenet-v2-imagenet-1.0-224';
export const LINK_THRESHOLD = 0.7;
const modelDirectory = new URL('../models/mobilenet-v2/', import.meta.url);
const imageSize = 224;
let model: Promise<MobileNet> | undefined;

async function loadModel(): Promise<MobileNet> {
    const manifest = JSON.parse(await readFile(new URL('model.json', modelDirectory), 'utf8'));
    const groups = manifest.weightsManifest as tf.io.WeightsManifestConfig;
    const shards = groups.flatMap(group => group.paths);
    const data = Buffer.concat(await Promise.all(shards.map(shard => readFile(new URL(shard, modelDirectory)))));
    return load({
        version: 2,
        alpha: 1.0,
        inputRange: [-1, 1],
        modelUrl: tf.io.fromMemory({
            modelTopology: manifest.modelTopology,
            weightSpecs: groups.flatMap(group => group.weights),
            weightData: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer,
        }),
    });
}

export function decideSpecies(label: string, confidence: number): ImageInference {
    const exactMatch = label.startsWith('jaguar,') ? 'onca' : null;
    const reason = confidence < LINK_THRESHOLD ? 'low_score' : exactMatch ? null : 'outside_catalog';
    const speciesId = reason === null ? exactMatch : null;
    return { model: IMAGE_MODEL_ID, label, confidence, species_id: speciesId,
        status: speciesId ? 'linked' : 'pending', reason };
}

export async function inferSpecies(photo: ArrayBuffer): Promise<ImageInference> {
    try {
        const pixels = await sharp(Buffer.from(photo), { limitInputPixels: 20_000_000 })
            .autoOrient()
            .resize(imageSize, imageSize, { fit: 'fill' })
            .flatten({ background: '#ffffff' })
            .toColourspace('srgb')
            .removeAlpha()
            .raw()
            .toBuffer();
        model ??= loadModel().catch(error => {
            model = undefined;
            throw error;
        });
        const classifier = await model;
        const input = tf.tensor3d(new Uint8Array(pixels), [imageSize, imageSize, 3], 'int32');
        try {
            const [prediction] = await classifier.classify(input, 1);
            if (!prediction || !Number.isFinite(prediction.probability)) {
                throw new Error('O modelo não devolveu uma classe utilizável.');
            }
            return decideSpecies(prediction.className, prediction.probability);
        } finally {
            input.dispose();
        }
    } catch (error) {
        console.warn('Inferência local indisponível:', (error as Error).message);
        return { model: IMAGE_MODEL_ID, label: null, confidence: null,
            species_id: null, status: 'pending', reason: 'unavailable' };
    }
}
