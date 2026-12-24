# Tests with public photos and videos

Made before any clip from the owner arrived. It shows how the gestures behave with real hands of many people. It is **not** the sealed test: the photos are single pictures, and nobody in the videos was using the app.

The hand tracking and the gesture code are the ones in the app. The photos and videos were used on the test computer only and are not part of this project.

## Real gestures, 1,700 photos

From [HaGRIDv2](https://github.com/hukenovs/hagrid), 34 kinds of hand signs, 50 photos each, held in front of the app as if the person stood still.

| What | Result |
|---|---|
| Two hands making a frame: the window opened | 84 of 100 |
| Any other sign: the window opened by accident | **0 of 1,600** |

In 11 of the 16 missed frames the tracker found only one of the two hands.

**Which pose is it?** Half of the photos were used to choose the limits. These numbers are from the other half.

| Sign in the photo | Read right | Taken for another gesture |
|---|---|---|
| Frame, both hands found and right | 42 of 52 | 0 |
| V sign (next look) | 39 of 47 | 1 frame hand, 3 pinches |
| Pinch (two similar signs) | 49 of 54 | 0 |
| Fist | 25 of 29 | 2 pinches |

One rule was added later: the V must stand up, with the tips apart. These numbers were taken with that rule.

## Hands that must do nothing, 20.8 minutes of video

| Video | Length | Windows | Pictures | Look changed |
|---|---|---|---|---|
| [People talking with their hands](https://huggingface.co/datasets/mapetrovska/gestures_videodataset) (98 short clips) | 3.3 min | **0** | **0** | **0** |
| [Nepali sign language letters](https://huggingface.co/datasets/Titung/nepali-sign-language-video) (56 clips, some in a dark room) | 17.5 min | **0** | **0** | 7 |

The 7 changes come from sign letters that hold up the same two fingers. The V rule was made stricter after watching these videos (the first 46 clips gave 20 changes before, 5 after), so this is not an untouched test.

**A weak spot.** With a print hanging exactly where the hands talk, hands do touch it by accident: 12 grabs and 3 throws in the 3.3 minutes of talking, 18 grabs, 1 throw and 5 crumples in the 17.5 minutes of sign language. That is why prints move to the edge after 7 seconds, and why deleting has an Undo button.

## Credits

HaGRIDv2 by Kapitanov, Kvanchiani, Nagaev and others, under its own [license](https://github.com/hukenovs/hagrid/blob/master/license/en_us.pdf), a variant of CC BY-SA 4.0 that allows commercial use. Nepali Sign Language Video Dataset, CC BY 4.0. Gestures Videodataset by mapetrovska, MIT.
