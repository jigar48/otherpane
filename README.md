# Otherpane

[![Test and publish](https://github.com/jigar48/otherpane/actions/workflows/site.yml/badge.svg)](https://github.com/jigar48/otherpane/actions/workflows/site.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-ff5c3a)](LICENSE)

Built by **Jigar Prajapati** | [Portfolio](https://jigar48.github.io/automatewithjigar) | [LinkedIn](https://www.linkedin.com/in/buildaiwith-jigar-prajapati/)

**Make a frame with your fingers. The world changes inside it.** A window opens between your hands and follows them. Close your hands and the picture drops out, ready to grab, throw or crumple. Everything runs on your own device.

### [Try it: jigar48.github.io/otherpane](https://jigar48.github.io/otherpane/)

[![A person makes a frame with their fingers. Inside it the room turns into a cartoon, then the picture drops out and is thrown to the edge](docs/demo.gif)](https://jigar48.github.io/otherpane/)

*The person is drawn, so no real face or home is shown. Hand tracking, gestures and effects are the app's own, drawn picture by picture.*

## How it works

| With your hands | What happens | Or press |
|---|---|---|
| Thumbs and index fingers make a frame | A window opens, stretches and tilts with you | Frame without hands |
| Two fingers up, like a V | Next look | Any look, or 1 to 7 |
| Close both hands while framing | The picture drops out | Take picture |
| Pinch a print | Move it, or throw it to the edge | Drag it |
| Open hand on a print, then a fist | It is crumpled and gone. Undo brings it back | Pictures, Delete |

**Seven looks:** cartoon, pencil, heat colors, neon, and three that play with time:

- **Vanish** keeps a picture of the empty room, so people disappear inside the frame.
- **3 seconds ago** shows what just happened there.
- **Freeze** stops the inside while the world goes on.

Your pictures hang on the edge of the screen. Save them as one collage, or record a clip of up to 15 seconds, tall or square, ready for LinkedIn.

No camera? A sample clip with a drawn person lets you try everything.

## Measured results

**The sealed test with real, unseen clips has not been run yet.** Its [rules](bench/RULES.md) are written, and its result will be published here, good or bad.

What is measured so far, with [public photos and videos of real hands](reports/public-material.md):

| What | Result |
|---|---|
| Frames made by real people that opened the window | 84 of 100 photos |
| Windows opened by any of 32 other hand signs | **0 of 1,600 photos** |
| Windows or pictures by accident while people talk or sign | **0 in 20.8 minutes** |
| Look changed by accident in the same videos | 7 times, all in sign language letters with the same two fingers |
| Speed on the test computer | about 29 pictures a second at medium quality, on a 4-core cloud computer **without a graphics card**. Not measured on a normal laptop yet |

The app measures itself: open **Help** to see the speed on your device. If it falls below 24 pictures a second, it lowers its own quality.

## Honest limits

- It needs light, and both hands fully in the picture. Most missed frames happened because only one hand was found.
- It follows two hands. In a room full of waving people it may follow the wrong ones.
- It needs a reasonably fast device. On the test computer the hand tracking manages only 9 looks a second. There, with the drawn clip at normal speed, the window opened 15 of 15 times, but only 7 of 10 look changes and 3 of 10 hand-made pictures were noticed. Going through the same clip picture by picture, it notices all of them. The buttons always work.
- Vanish needs a camera that stays still. If the light or the room changes, save the empty room again.
- Hands that talk right on top of a print can grab it by accident. Prints move to the edge after 7 seconds, and Undo brings back a crumpled one.
- "Heat colors" are only colors. A normal camera cannot measure heat.
- Clips have no sound. Browsers that cannot make MP4 save WebM.
- Tested in Chromium only, with films as the camera, and on a phone-sized screen. Not yet tested on a real phone, in Safari or in Firefox.
- The idea is not new. [finger-frame-effect](https://github.com/sophiamyang/finger-frame-effect), [GESTURE-FX](https://github.com/Amey-Thakur/GESTURE-FX) and others open a window between your fingers too, and some have prints, freeze or recording. Otherpane's own points are Vanish, prints you can throw and crumple, the collage, a recorded privacy test, and published test rules.

## Privacy

Camera pictures never leave the device. The page's own rules block every request to other sites. A [browser test](e2e/run.mjs) writes down everything the browser sends while hands frame, take pictures and throw them, and fails if anything goes elsewhere. There are no accounts, no tracking and no face recognition. The camera goes off when you press Stop, hide the page or leave it.

After the first visit it works without internet.

## The AI

[MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) by Google finds 21 points on each hand. It is served from this site, not from Google. The app stays on version 0.10.35 of the library on purpose: newer versions send usage numbers to Google. The [build](scripts/assets.mjs) stops if such code ever comes in.

What the points mean is decided by [plain, tested code](src/hand): no second AI, nothing learned from you.

## Run it yourself

```bash
npm install
npm run dev
```

`npm test` runs the rule tests. `npm run build && npm run test:browser` runs the browser tests (needs ffmpeg and `npx playwright install chromium`).

## Credits

Hand tracking: MediaPipe by Google (Apache 2.0). Lettering: Anybody (SIL OFL 1.1). Drawn hands: WebXR Input Profiles (MIT). Test material: HaGRIDv2, Nepali Sign Language Video Dataset (CC BY 4.0), Gestures Videodataset (MIT), [details](reports/public-material.md). The drawn person, the room and the [music](video/music.py) are made by code in this project. [All licenses](public/licenses/README.md).

Otherpane is free under the [MIT license](LICENSE).
