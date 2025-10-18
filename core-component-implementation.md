# Core Component Implementation Guide

## Overview
This document provides a comprehensive technical breakdown of the core components in "The Confused" - an interactive art installation that uses face tracking to create a dynamic visual experience where circles transform into the Mona Lisa based on viewer distance.

## 1. Face Tracking & Distance Calculation

### 1.1 FaceMesh Model Configuration
```javascript
faceMesh = ml5.faceMesh();
video = createCapture(VIDEO);
video.size(320, 240); // Optimized resolution for performance
faceMesh.detectStart(video, gotFaces);
```

**Why 320×240 Resolution?**
- **Performance Balance**: FaceMesh requires sufficient resolution to identify 468 facial keypoints, but higher resolution degrades frame rate
- **Test Results**: This resolution maintains stable 30fps performance
- **Accuracy**: Provides adequate tracking precision for the interaction design

### 1.2 Distance Calculation Method
The system calculates distance through facial bounding box area as a percentage of video frame:

```javascript
function getFaceBoundingBox(face) {
  let keypoints = face.keypoints;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  
  for (let kp of keypoints) {
    if (kp.x < minX) minX = kp.x;
    if (kp.x > maxX) maxX = kp.x;
    if (kp.y < minY) minY = kp.y;
    if (kp.y > maxY) maxY = kp.y;
  }
  
  return {
    width: maxX - minX,
    height: maxY - minY
  };
}

// Calculate area percentage
let faceBox = getFaceBoundingBox(face);
let videoArea = 320 * 240;
let faceAreaPercent = (faceBox.width * faceBox.height) / videoArea;
```

### 1.3 Distance Threshold Design
| faceAreaPercent | Approximate Distance | Visual State | Design Intent |
|----------------|---------------------|--------------|---------------|
| < 0.01 | > 2m | Circles disappear, Mona Lisa appears | "Epiphany" distance |
| 0.01 - 0.05 | 1-2m | Circles shrink (5%-60%) | Transition zone |
| 0.05 - 0.3 | 0.5-1m | Normal circles (60%-99%) | "Lost" zone |
| > 0.3 | < 0.5m | Circles fill grid (100%) | "Complete coverage" state |

These thresholds are calibrated through real-world testing to ensure good interaction rhythm in typical exhibition spaces (3-5 meter depth).

## 2. Multi-Face Processing Strategy

### 2.1 Problem
Exhibition spaces may have multiple people simultaneously in camera view.

### 2.2 Solution: Center-Based Face Selection
```javascript
function getClosestFaceToCenter(faces) {
  if (faces.length === 0) return null;
  if (faces.length === 1) return faces[0];
  
  let videoCenterX = 160; // 320/2
  let videoCenterY = 120; // 240/2
  let minDistance = Infinity;
  let closestFace = null;
  
  for (let face of faces) {
    let center = getFaceCenterSampled(face, 117); // Sampling optimization
    let distance = (center.x - videoCenterX)**2 + (center.y - videoCenterY)**2;
    
    if (distance < minDistance) {
      minDistance = distance;
      closestFace = face;
    }
  }
  return closestFace;
}
```

### 2.3 Sampling Optimization
- **Original**: FaceMesh outputs 468 keypoints, calculating average of all points is time-consuming
- **Optimized**: Sample every 4th point (117 total points)
- **Result**: 4x performance improvement with minimal accuracy loss
- **Accuracy**: Center point position error < 2 pixels (imperceptible)

## 3. Adaptive Grid System

### 3.1 Design Goal
Maintain reasonable circle density regardless of screen aspect ratio (16:9, 4:3, 21:9).

### 3.2 Implementation
```javascript
let ratio = width / height;
let gridNumber = floor(ratio * 500); // 500 is base density

gridCols = floor(sqrt(gridNumber * ratio));
gridRows = floor(gridCols / ratio);

// Safety lower bounds
if (gridCols < 5) gridCols = 5;
if (gridRows < 5) gridRows = 5;

cellWidth = width / gridCols;
cellHeight = height / gridRows;
```

### 3.3 Examples
- **1920×1080 (16:9)** → ~26 columns × 15 rows = 390 circles
- **1024×768 (4:3)** → ~20 columns × 15 rows = 300 circles

## 4. Circle Tracking Algorithm

### 4.1 Core Logic
Each circle tracks face position within its grid cell:

```javascript
// Convert face position to movement offset (-1 to 1)
let offsetXPercent = map(mirroredX, 0, 320, -1, 1);
let offsetYPercent = map(mirroredY, 0, 240, -1, 1);

// Calculate grid center
let gridCenterX = -width/2 + s.gridX * cellWidth + cellWidth/2;
let gridCenterY = -height/2 + s.gridY * cellHeight + cellHeight/2;

if (isFullscreenMode) {
  // Fullscreen mode: stationary
  s.x = gridCenterX;
  s.y = gridCenterY;
  s.z = 0;
} else {
  // Normal mode: track within cell
  let maxMoveX = cellWidth / 2;
  let maxMoveY = cellHeight / 2;
  
  s.x = gridCenterX + offsetXPercent * maxMoveX;
  s.y = gridCenterY + offsetYPercent * maxMoveY;
  s.z = offsetXPercent * 50; // Add depth variation
}
```

### 4.2 Visual Effect
- **Audience moves head left** → All circles move right (mirrored tracking)
- **Creates illusion**: "Circles are avoiding/surrounding you"

## 5. Circle-to-Rectangle Morphing

### 5.1 Design Motivation
When audience gets very close, circles should fill entire grid cells, creating "complete coverage" visual.

### 5.2 Implementation
```javascript
let sizePercent = map(faceAreaPercent, 0.05, 0.3, 0.6, 0.99);

// Calculate rectangularization progress (0=circle, 1=rectangle)
let rectProgress = map(sizePercent, 0.5, 1.0, 0, 1);
rectProgress = constrain(rectProgress, 0, 1);

if (rectProgress > 0.5) {
  // Draw rectangle
  let rectWidth = lerp(sphereSize, cellWidth, rectProgress);
  let rectHeight = lerp(sphereSize, cellHeight, rectProgress);
  rect(0, 0, rectWidth, rectHeight);
} else {
  // Draw circle
  circle(0, 0, sphereSize);
}
```

### 5.3 Visual Logic
```
Distance far → Small circles (60% cellSize)
    ↓
Distance medium → Large circles (99% cellSize) ← Still circular
    ↓
Distance close → Rectangles (100% cellSize) ← Fill grid
```

## 6. Mona Lisa Implementation

### 6.1 Image Data Format
**Challenge**: p5.js `loadImage()` cannot reliably asynchronously load external images in WebGL mode.

**Solution**: Preprocess image as RGB array:

```javascript
// Python preprocessing script
from PIL import Image
import json

img = Image.open('monalisa.jpg')
img = img.resize((750, 1119))  # Maintain original aspect ratio
pixels = list(img.getdata())   # [(R,G,B), (R,G,B), ...]

with open('monalisa.txt', 'w') as f:
    json.dump(pixels, f)
```

**p5.js Loading**:
```javascript
function preload() {
  monalisaData = loadStrings('asset/monalisa.txt');
}

function setup() {
  let rgbArray = JSON.parse(monalisaData[0]);
  monalisaImage = createImage(750, 1119);
  monalisaImage.loadPixels();
  
  for (let i = 0; i < rgbArray.length; i++) {
    let pixelIndex = i * 4;
    monalisaImage.pixels[pixelIndex] = rgbArray[i][0];     // R
    monalisaImage.pixels[pixelIndex + 1] = rgbArray[i][1]; // G
    monalisaImage.pixels[pixelIndex + 2] = rgbArray[i][2]; // B
    monalisaImage.pixels[pixelIndex + 3] = 255;            // A
  }
  monalisaImage.updatePixels();
}
```

### 6.2 Dynamic Circle Color Sampling
**Dynamic Region Sampling**:
To avoid static repetition, circle colors are sampled from dynamically changing regions of Mona Lisa:

```javascript
// Change sampling region every 3 seconds
if (millis() - lastRegionChangeTime > 3000) {
  let centerRegionPercent = 0.1; // Use 10% of image
  let maxOffsetX = monalisaImage.width * (1 - centerRegionPercent);
  let maxOffsetY = monalisaImage.height * (1 - centerRegionPercent);
  
  regionOffsetX = random(0, maxOffsetX);
  regionOffsetY = random(0, maxOffsetY);
  
  // Trigger glitch effect
  glitchActive = true;
  glitchStartTime = millis();
  playTVStaticNoise();
}

// Sample color from dynamic region
let regionWidth = monalisaImage.width * 0.1;
let regionHeight = monalisaImage.height * 0.1;

let monaX = floor(map(s.gridX, 0, gridCols-1, regionOffsetX, regionOffsetX + regionWidth));
let monaY = floor(map(s.gridY, 0, gridRows-1, regionOffsetY, regionOffsetY + regionHeight));

let pixelIndex = (monaY * monalisaImage.width + monaX) * 4;
let r = monalisaImage.pixels[pixelIndex];
let g = monalisaImage.pixels[pixelIndex + 1];
let b = monalisaImage.pixels[pixelIndex + 2];

fill(r, g, b);
```

**Effect**:
- Circle colors change every 3 seconds (sampling different parts of Mona Lisa)
- Even when repeatedly approaching, each circle arrangement is slightly different

### 6.3 RGB Channel Separation Glitch Effect
**Visual Design**: During region switching, create VHS-like color separation glitch:

```javascript
if (glitchActive) {
  // Sample three color channels from slightly different positions
  let monaX_R = floor(map(s.gridX, 0, gridCols-1, regionOffsetX, regionOffsetX + regionWidth));
  let monaX_G = floor(map(s.gridX, 0, gridCols-1, regionOffsetX + random(-5,5), regionOffsetX + regionWidth));
  let monaX_B = floor(map(s.gridX, 0, gridCols-1, regionOffsetX + random(-5,5), regionOffsetX + regionWidth));
  
  // Extract separated RGB
  r = monalisaImage.pixels[(monaY_R * width + monaX_R) * 4];
  g = monalisaImage.pixels[(monaY_G * width + monaX_G) * 4 + 1];
  b = monalisaImage.pixels[(monaY_B * width + monaX_B) * 4 + 2];
  
  // Position jitter
  glitchOffsetX = random(-cellWidth * 0.5, cellWidth * 0.5);
  glitchOffsetY = random(-cellHeight * 0.5, cellHeight * 0.5);
  translate(glitchOffsetX, glitchOffsetY, random(-50, 50));
}
```

**Duration**: 300ms (just noticeable, not annoying)

### 6.4 Dissolve Effect (Dissolve Transition)
**Logic**:
```javascript
// Update dissolve progress based on face size
if (faceAreaPercent < 0.01) {
  // Face disappears → Mona Lisa fades in
  dissolveProgress = min(1, dissolveProgress + 0.02);
} else {
  // Face appears → Mona Lisa fades out
  dissolveProgress = max(0, dissolveProgress - 0.05);
}

// Draw Mona Lisa
push();
translate(0, 0, -300); // Fixed in background
tint(255, 255 * dissolveProgress); // Alpha transparency
texture(monalisaImage);
plane(750, 1119);
pop();
```

**Parameter Tuning Rationale**:
- **Fade-in speed (0.02/frame)**: Slow appearance, enhances mystery
- **Fade-out speed (0.05/frame)**: Quick disappearance, prevents audience "cheating" (quick head movement to peek)

## 7. Firefly Particle System

### 7.1 Initialization
```javascript
function initializeFireflies() {
  fireflies = [];
  let numFireflies = 80;
  let frameWidth = 750, frameHeight = 1119;
  let margin = 500; // Firefly spawn range
  
  for (let i = 0; i < numFireflies; i++) {
    let spawnArea = random();
    let x, y;
    
    // 30% top, 25% right, 25% left, 20% bottom
    if (spawnArea < 0.3) {
      x = random(-frameWidth/2 - margin, frameWidth/2 + margin);
      y = random(-frameHeight/2 - margin, -frameHeight/2);
    } else if (spawnArea < 0.55) {
      x = random(frameWidth/2, frameWidth/2 + margin);
      y = random(-frameHeight/2 - margin, frameHeight/2 + margin);
    }
    // ... (left and bottom similar)
    
    fireflies.push({
      x: x, y: y,
      z: random(-350, -250), // Around Mona Lisa depth
      vx: 0, vy: 0, vz: 0,
      brightness: random(0.5, 1.0),
      phase: random(TWO_PI), // Flicker phase
      size: random(3, 8)
    });
  }
}
```

### 7.2 Vector Field-Driven Movement
Uses Perlin Noise to generate natural flowing paths:

```javascript
function updateFireflies() {
  noiseOffset += 0.01; // Noise time evolution
  
  for (let fly of fireflies) {
    // Sample Perlin noise based on position
    let noiseScale = 0.003;
    let angle = noise(fly.x * noiseScale, fly.y * noiseScale, noiseOffset) * TWO_PI * 2;
    
    // Combine upward float + noise direction
    let forceX = cos(angle) * 0.3;
    let forceY = sin(angle) * 0.3 - 0.5; // -0.5 provides upward base force
    let forceZ = (noise(fly.x * noiseScale + 100, fly.y * noiseScale + 100, noiseOffset) - 0.5) * 0.2;
    
    // Update velocity and position
    fly.vx += forceX;
    fly.vy += forceY;
    fly.vz += forceZ;
    
    fly.vx *= 0.95; // Damping
    fly.vy *= 0.95;
    fly.vz *= 0.95;
    
    fly.x += fly.vx;
    fly.y += fly.vy;
    fly.z += fly.vz;
    
    // Boundary wrapping
    if (fly.y < -frameHeight/2 - margin) {
      fly.y = frameHeight/2 + margin;
      fly.x = random(-frameWidth/2 - margin, frameWidth/2 + margin);
    }
    // ... (other boundaries)
    
    fly.phase += 0.1; // Update flicker phase
  }
}
```

**Why Perlin Noise?**
- `random()` produces jittery movement → unnatural
- Perlin Noise produces continuous flow → simulates fireflies floating in air currents

### 7.3 Halo & Flicker Rendering
```javascript
function drawFireflies(opacity) {
  for (let fly of fireflies) {
    // Sine wave flicker (0 to 1)
    let flicker = (sin(fly.phase) + 1) / 2;
    let alpha = fly.brightness * flicker * 255 * opacity;
    
    // Outer halo
    fill(255, 255, 150, alpha * 0.3);
    circle(0, 0, fly.size * 3);
    
    // Core
    fill(255, 255, 200, alpha);
    circle(0, 0, fly.size);
  }
}
```

**Visual Layers**:
- **Outer ring**: Light yellow, 30% transparency, 3x size → simulates halo diffusion
- **Inner core**: Bright yellow, fully opaque → firefly body

**Mona Lisa Integration**:
```javascript
drawFireflies(dissolveProgress);
```
Fireflies only appear when Mona Lisa is visible (opacity bound to dissolveProgress)

## 8. Sound Design

### 8.1 TV Static Noise
**Purpose**: Simulate message interference, corresponding to visual chaos of circles

```javascript
function initializeTVNoise() {
  tvNoise = new Tone.Noise("white");
  
  // Bandpass filter shapes frequency (like old TV)
  noiseFilter = new Tone.Filter({
    type: "bandpass",
    frequency: 2000, // Mid-frequency
    Q: 0.5
  });
  
  // Volume envelope (quick burst)
  noiseEnvelope = new Tone.AmplitudeEnvelope({
    attack: 0.02,
    decay: 0.1,
    sustain: 0.3,
    release: 0.15
  });
  
  tvNoise.connect(noiseFilter)
         .connect(new Tone.Gain(0.1))
         .connect(noiseEnvelope)
         .toDestination();
  
  tvNoise.volume.value = -20; // -20dB (relatively quiet)
}

// Trigger during region switching
function playTVStaticNoise() {
  await Tone.start();
  if (tvNoise.state !== "started") tvNoise.start();
  noiseEnvelope.triggerAttackRelease(0.3); // 300ms burst
}
```

**Why Bandpass Filter?**
- White noise full frequency → harsh
- Bandpass filter retains ~2000Hz → similar to CRT TV "buzzing" sound

### 8.2 Organ Sacred Music
**Purpose**: Create sacred, epiphanic atmosphere, corresponding to Mona Lisa appearance

```javascript
function initializeOrgan() {
  // Cathedral reverb
  organReverb = new Tone.Reverb({
    decay: 8,      // 8 second reverb tail
    preDelay: 0.1,
    wet: 0.7       // 70% wet signal
  }).toDestination();
  
  // Polyphonic synthesizer (organ timbre)
  organSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: "sine" }, // Pure sine wave
    envelope: {
      attack: 2,   // 2 second attack
      decay: 1,
      sustain: 0.8,
      release: 4   // 4 second release
    },
    volume: -15
  }).connect(organReverb);
}

function playOrgan() {
  const chords = [
    ["C3", "E3", "G3"],   // C major
    ["F3", "A3", "C4"],   // F major
    ["G3", "B3", "D4"],   // G major
    ["C3", "E3", "G3"]    // Back to C
  ];
  
  let chordIndex = 0;
  organSynth.triggerAttack(chords[0]);
  
  // Change chord every 8 seconds
  organSynth.chordInterval = setInterval(() => {
    organSynth.triggerRelease(chords[chordIndex]);
    chordIndex = (chordIndex + 1) % 4;
    
    setTimeout(() => {
      organSynth.triggerAttack(chords[chordIndex]);
    }, 500); // 500ms silence between chords
  }, 8000);
}
```

**Chord Progression Choice**:
C → F → G → C is the most basic "Authentic Cadence", common in religious hymns, giving a "resolution" and "completion" feeling.

**Pitch Range Choice**:
Uses C3-D4 (low octave) rather than high pitches because:
- Low frequencies have more weight
- Simulates cathedral organ's rich timbre
- Avoids harshness, maintains contemplative atmosphere

**Integration Logic**:
```javascript
// Detect in draw()
if (dissolveProgress > 0.5 && !organPlaying) {
  playOrgan();
  organPlaying = true;
} else if (dissolveProgress < 0.3 && organPlaying) {
  stopOrgan();
  organPlaying = false;
}
```

## 9. Background Text Hints

### 9.1 Design Motivation
First-time viewers might not know to "step back"

### 9.2 Implementation: Geometric Text Rendering
```javascript
// Only show hint when circles are visible
if (sizePercent > 0 && circleOpacity > 0) {
  push();
  translate(0, 0, -100); // Behind circles
  
  let textOpacity = map(circleOpacity, 0, 255, 0, 30);
  fill(100, 100, 100, textOpacity); // Gray semi-transparent
  
  // Use rectangles to construct letters
  drawLetterS(startX + letterSpacing * 0, y, ...);
  drawLetterT(startX + letterSpacing * 1, y, ...);
  // ...
  pop();
}
```

**Why Geometric Shapes Instead of text()?**
- `text()` has poor performance and bugs in WebGL mode
- Geometric shapes allow precise depth control (Z-axis)
- More consistent with overall "geometric abstract" style

**Transparency Strategy**:
- Maximum transparency only 30 (almost invisible)
- Linked to circle transparency → hint disappears when circles disappear
- Avoids "instruction text" breaking immersion

## 10. Performance Optimization Strategies

### 10.1 Frame Rate Limiting
```javascript
frameRate(30); // Set in setup()
```

**Rationale**:
- FaceMesh computation already consumes significant CPU
- 60fps vs 30fps has minimal impact on visual smoothness for this work
- Reducing frame rate decreases computation burden by 50%

### 10.2 Sampling Optimization
```javascript
function getFaceCenterSampled(face, sampleCount = 117) {
  let keypoints = face.keypoints;
  let totalPoints = keypoints.length;
  let step = Math.floor(totalPoints / sampleCount);
  
  let sumX = 0, sumY = 0;
  let actualSamples = 0;
  
  for (let i = 0; i < totalPoints; i += step) {
    if (actualSamples >= sampleCount) break;
    sumX += keypoints[i].x;
    sumY += keypoints[i].y;
    actualSamples++;
  }
  
  return {
    x: sumX / actualSamples,
    y: sumY / actualSamples
  };
}
```

**Test Results**:
- **Full calculation**: ~18fps
- **Sampled calculation**: ~30fps
- **Accuracy loss**: Center point position error < 2 pixels (imperceptible)

### 10.3 Video Resolution Trade-offs
| Resolution | FPS | Tracking Accuracy | Choice |
|------------|-----|-------------------|---------|
| 640×480 | ~15 | Highest | ❌ Too slow |
| 320×240 | ~30 | High | ✅ Best balance |
| 160×120 | ~45 | Medium | ❌ Insufficient accuracy |

### 10.4 Conditional Rendering
```javascript
// Only render elements when needed
if (dissolveProgress > 0) {
  drawMonalisa();
  drawFireflies();
}

if (sizePercent > 0 && circleOpacity > 0) {
  drawCircles();
  drawHintText();
}
```

Avoids rendering completely transparent (invisible) elements.

## 11. System Architecture Summary

### 11.1 Main Components
1. **Face Tracking System**: ML5 FaceMesh for real-time facial keypoint detection
2. **Distance Calculation**: Bounding box area percentage for proximity sensing
3. **Grid System**: Adaptive circle grid that responds to screen aspect ratio
4. **Circle Tracking**: Individual circle movement within grid cells
5. **Mona Lisa Rendering**: Preprocessed image data with dynamic color sampling
6. **Particle System**: Firefly particles with Perlin noise-driven movement
7. **Audio System**: TV static noise and organ music with spatial triggers
8. **UI Hints**: Geometric text rendering for user guidance

### 11.2 Data Flow
```
Camera Input → FaceMesh → Face Detection → Distance Calculation → 
Visual State Update → Circle Movement → Color Sampling → Rendering
```

### 11.3 Performance Considerations
- **30fps target** for smooth interaction
- **Sampling optimization** for face center calculation
- **Conditional rendering** to avoid unnecessary computations
- **Resolution optimization** balancing accuracy and performance

This implementation creates a responsive, immersive interactive art experience that seamlessly blends computer vision, procedural graphics, and spatial audio to create an engaging exploration of the relationship between proximity, perception, and artistic revelation.
