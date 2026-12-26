import assert from "node:assert/strict";
import { isVideoRequest } from "../lib/policy.ts";

const shouldBlock = [
  "now give me a video",
  "I want a video",
  "this should be a video",
  "make it move",
  "create a short video of a blue mug",
  "animate this photo",
];

const shouldAllow = [
  "a poster for a video store",
  "a photo of a video camera",
  "make a poster for a video store",
  "A product photo of a matte blue ceramic mug on warm oak",
];

for (const prompt of shouldBlock) {
  assert.equal(isVideoRequest(prompt), true, `Expected video request to be caught: "${prompt}"`);
}

for (const prompt of shouldAllow) {
  assert.equal(isVideoRequest(prompt), false, `Expected image request to be allowed: "${prompt}"`);
}

console.log(`PASS: ${shouldBlock.length} video requests caught, ${shouldAllow.length} image requests allowed.`);
