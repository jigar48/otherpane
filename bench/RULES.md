# Test rules, written before any clip arrived

**What is tested.** The finished site in a real browser. Each clip plays the part of the camera, at normal speed. The result is the app's own list of what it noticed. Nothing in the app knows that it is a test.

**The clips.** One person films 15 short clips from a [fixed list](plan.mjs): frame, stretch, tilt, change the look, take a picture, move, throw, crumple, dim light, a busy room with another person, and 30 seconds of normal life in which nothing may happen. The clips show a person and a home, so they are **never in this project or online**.

**Keeping parts apart.** Clips named `A` are open: they may be watched and used to improve the app. Clips named `B` are **sealed**: at least half of all clips. Nobody opens, previews or tunes on them. When the app is frozen, they run **once**, and whatever comes out is published. The report names the exact version of the code and a fingerprint of every clip.

**Prints.** For moving, throwing and crumpling, the test puts a print in the middle of the picture, and a new one when it is gone.

**Scoring.**
- The list says how often each gesture is made. *Recognized* is how many of those the app noticed, *missed* is the rest.
- *By accident* is every event more than asked for, of any kind, in any clip.
- Only numbers are compared, not moments. If the app misses a gesture and makes the same one up a second later, this test does not see it. In the clip without gestures nothing can hide.
- *Steady*: in the first clip, the share of time the window stayed open from its first opening to its last closing.
- *Speed*: new pictures on the screen a second. *Delay*: from the moment the browser gives us a camera picture to the moment it is drawn. The camera and the screen add their own delay, which a browser cannot measure.

**One person, one home.** Even a perfect score would only show that it works for this person, these rooms and this camera.
