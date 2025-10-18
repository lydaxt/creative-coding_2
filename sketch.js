let video;
let faceMesh;
let faces = [];
let offsetZ = 0;
let gridCols, gridRows;
let cellWidth, cellHeight;
let spheres = [];
let previousFaceCenter = null;
let previousFaceAreaPercent = 0;
let lastFaceDetectionTime = 0;
let noFaceTimeout = 5000;
let monalisaData;
let monalisaImage;
let dissolveProgress = 0;
let regionOffsetX = 0;
let regionOffsetY = 0;
let lastRegionChangeTime = 0;
let regionChangeInterval = 3000;
let glitchActive = false;
let glitchStartTime = 0;
let glitchDuration = 300;
let fireflies = [];
let noiseOffset = 0;
let isFullscreenMode = false;
let tvNoise;
let noiseFilter;
let noiseEnvelope;
let organSynth;
let organReverb;
let organPlaying = false;

function preload() {
  faceMesh = ml5.faceMesh();
  monalisaData = loadStrings('asset/monalisa.txt');
}

function setup() {
  createCanvas(windowWidth, windowHeight, WEBGL);
  frameRate(30);

  video = createCapture(VIDEO);
  video.size(320, 240);
  video.hide();

  faceMesh.detectStart(video, gotFaces);  
  initializeTVNoise();
  initializeOrgan();
  
  let rgbArray = JSON.parse(monalisaData[0]);
  let imgWidth = 750;
  let imgHeight = 1119;
  
  monalisaImage = createImage(imgWidth, imgHeight);
  monalisaImage.loadPixels();
  for (let i = 0; i < rgbArray.length; i++) {
    let pixelIndex = i * 4;
    monalisaImage.pixels[pixelIndex] = rgbArray[i][0];
    monalisaImage.pixels[pixelIndex + 1] = rgbArray[i][1];
    monalisaImage.pixels[pixelIndex + 2] = rgbArray[i][2];
    monalisaImage.pixels[pixelIndex + 3] = 255;
  }
  monalisaImage.updatePixels();
  
  let ratio = width / height;
  let gridNumber = floor(ratio * 500);
  
  gridCols = floor(sqrt(gridNumber * ratio));
  gridRows = floor(gridCols / ratio);
  
  if (gridCols < 5) gridCols = 5;
  if (gridRows < 5) gridRows = 5;
  
  cellWidth = width / gridCols;
  cellHeight = height / gridRows;
  
  for (let i = 0; i < gridCols; i++) {
    for (let j = 0; j < gridRows; j++) {
      spheres.push({
        gridX: i,
        gridY: j,
        x: 0,
        y: 0,
        z: 0
      });
    }
  }
  
  initializeFireflies();
}

function draw() {
  background(0);
  
  offsetZ += 5;
  noiseOffset += 0.01;
  
  if (millis() - lastRegionChangeTime > regionChangeInterval) {
    let centerRegionPercent = 0.1;
    let maxOffsetX = monalisaImage.width * (1 - centerRegionPercent);
    let maxOffsetY = monalisaImage.height * (1 - centerRegionPercent);
    
    regionOffsetX = random(0, maxOffsetX);
    regionOffsetY = random(0, maxOffsetY);
    lastRegionChangeTime = millis();
    
    glitchActive = true;
    glitchStartTime = millis();
    
    if (dissolveProgress < 0.5) {
      playTVStaticNoise();
    }
  }
  
  if (glitchActive && millis() - glitchStartTime > glitchDuration) {
    glitchActive = false;
  }

  let faceAreaPercent = 0;
  let currentFaceCenter = null;
  
  if (faces.length > 0) {
    let audienceFace = getClosestFaceToCenter(faces);
    currentFaceCenter = getFaceCenter(audienceFace);
    
    let faceBox = getFaceBoundingBox(audienceFace);
    let videoArea = 320 * 240;
    faceAreaPercent = (faceBox.width * faceBox.height) / videoArea;
    
    previousFaceCenter = currentFaceCenter;
    previousFaceAreaPercent = faceAreaPercent;
    
    lastFaceDetectionTime = millis();
  } else if (previousFaceCenter !== null) {
    currentFaceCenter = previousFaceCenter;
    faceAreaPercent = previousFaceAreaPercent;
    
    if (millis() - lastFaceDetectionTime > noFaceTimeout) {
      faceAreaPercent = 0.146;
      currentFaceCenter = { x: 160, y: 120 };
      previousFaceCenter = { x: 160, y: 120 };
      previousFaceAreaPercent = faceAreaPercent;
      isFullscreenMode = false;
      dissolveProgress = 0;
      lastFaceDetectionTime = millis();
    }
  }
  
  if (currentFaceCenter !== null) {
    let mirroredX = 320 - currentFaceCenter.x;
    let mirroredY = currentFaceCenter.y;
    
    let offsetXPercent = map(mirroredX, 0, 320, -1, 1);
    let offsetYPercent = map(mirroredY, 0, 240, -1, 1);
    
    if (faceAreaPercent > 0.3) {
      isFullscreenMode = true;
    } else if (faceAreaPercent < 0.25) {
      isFullscreenMode = false;
    }
    
    for (let s of spheres) {
      let gridCenterX = -width/2 + s.gridX * cellWidth + cellWidth / 2;
      let gridCenterY = -height/2 + s.gridY * cellHeight + cellHeight / 2;
      
      if (isFullscreenMode) {
        s.x = gridCenterX;
        s.y = gridCenterY;
        s.z = 0;
      } else {
        let maxMoveX = cellWidth / 2 * 1;
        let maxMoveY = cellHeight / 2 * 1;
        
        s.x = gridCenterX + offsetXPercent * maxMoveX;
        s.y = gridCenterY + offsetYPercent * maxMoveY;
        s.z = offsetXPercent * 50;
      }
    }
  } else if (faceAreaPercent > 0) {
    for (let s of spheres) {
      let gridCenterX = -width/2 + s.gridX * cellWidth + cellWidth / 2;
      let gridCenterY = -height/2 + s.gridY * cellHeight + cellHeight / 2;
      
      s.x = gridCenterX;
      s.y = gridCenterY;
      s.z = 0;
    }
  }
  
  if (faceAreaPercent < 0.01) {
    dissolveProgress = min(1, dissolveProgress + 0.02);
  } else {
    dissolveProgress = max(0, dissolveProgress - 0.05);
  }
  
  if (dissolveProgress > 0.5 && !organPlaying) {
    playOrgan();
    organPlaying = true;
  } else if (dissolveProgress < 0.3 && organPlaying) {
    stopOrgan();
    organPlaying = false;
  }
  
    if (dissolveProgress > 0) {
    push();
    translate(0, 0, -300);
    imageMode(CENTER);
    
    tint(255, 255 * dissolveProgress);
    texture(monalisaImage);
    noStroke();
    plane(750, 1119);
    noTint();
    pop();
    
    updateFireflies();
    drawFireflies(dissolveProgress);
  }
  
  let sizePercent;
  
  if (faceAreaPercent < 0.01) {
    sizePercent = 0;
  } else if (faceAreaPercent < 0.05) {
    sizePercent = map(faceAreaPercent, 0.01, 0.05, 0.05, 0.6);
  } else if (isFullscreenMode) {
    sizePercent = 1.0;
  } else {
    sizePercent = map(faceAreaPercent, 0.05, 0.3, 0.6, 0.99);
  }
  
  let sphereSize = min(cellWidth, cellHeight) * sizePercent;
  
  let circleOpacity = 255;
  if (faceAreaPercent < 0.05) {
    circleOpacity = map(faceAreaPercent, 0.01, 0.05, 0, 255);
    circleOpacity = constrain(circleOpacity, 0, 255);
  }
  
  if (sizePercent > 0 && circleOpacity > 0) {
    push();
    translate(0, 0, -100);
    
  let textOpacity = map(circleOpacity, 0, 255, 0, 30);
    fill(100, 100, 100, textOpacity);
    noStroke();
    
    let letterSize = height * 0.2;
    let letterWidth = letterSize * 0.6;
    let letterSpacing = letterSize * 0.7;
    let lineWeight = letterSize * 0.15;
    
    let totalWidth = letterSpacing * 8;
    let startX = -totalWidth / 2;
    let y = 0;
    
    drawLetterS(startX + letterSpacing * 0, y, letterWidth, letterSize, lineWeight);
    drawLetterT(startX + letterSpacing * 1, y, letterWidth, letterSize, lineWeight);
    drawLetterE(startX + letterSpacing * 2, y, letterWidth, letterSize, lineWeight);
    drawLetterP(startX + letterSpacing * 3, y, letterWidth, letterSize, lineWeight);
    drawLetterB(startX + letterSpacing * 5, y, letterWidth, letterSize, lineWeight);
    drawLetterA(startX + letterSpacing * 6, y, letterWidth, letterSize, lineWeight);
    drawLetterC(startX + letterSpacing * 7, y, letterWidth, letterSize, lineWeight);
    drawLetterK(startX + letterSpacing * 8, y, letterWidth, letterSize, lineWeight);
    
    pop();
  }
  
  if (sizePercent > 0 && circleOpacity > 0) {
    monalisaImage.loadPixels();
    
    for (let s of spheres) {
      push();
      translate(s.x, s.y, s.z);
      
      let centerRegionPercent = 0.1;
      let regionWidth = monalisaImage.width * centerRegionPercent;
      let regionHeight = monalisaImage.height * centerRegionPercent;
      
      let glitchOffsetX = 0;
      let glitchOffsetY = 0;
      let glitchOffsetZ = 0;
      let r, g, b;
      
      if (glitchActive) {
        glitchOffsetX = random(-cellWidth * 0.5, cellWidth * 0.5);
        glitchOffsetY = random(-cellHeight * 0.5, cellHeight * 0.5);
        glitchOffsetZ = random(-50, 50);
        
        let monaX_R = floor(map(s.gridX, 0, gridCols - 1, regionOffsetX, regionOffsetX + regionWidth - 1));
        let monaY_R = floor(map(s.gridY, 0, gridRows - 1, regionOffsetY, regionOffsetY + regionHeight - 1));
        
        let monaX_G = floor(map(s.gridX, 0, gridCols - 1, regionOffsetX + random(-5, 5), regionOffsetX + regionWidth - 1));
        let monaY_G = floor(map(s.gridY, 0, gridRows - 1, regionOffsetY + random(-5, 5), regionOffsetY + regionHeight - 1));
        
        let monaX_B = floor(map(s.gridX, 0, gridCols - 1, regionOffsetX + random(-5, 5), regionOffsetX + regionWidth - 1));
        let monaY_B = floor(map(s.gridY, 0, gridRows - 1, regionOffsetY + random(-5, 5), regionOffsetY + regionHeight - 1));
        
        monaX_R = constrain(monaX_R, 0, monalisaImage.width - 1);
        monaY_R = constrain(monaY_R, 0, monalisaImage.height - 1);
        monaX_G = constrain(monaX_G, 0, monalisaImage.width - 1);
        monaY_G = constrain(monaY_G, 0, monalisaImage.height - 1);
        monaX_B = constrain(monaX_B, 0, monalisaImage.width - 1);
        monaY_B = constrain(monaY_B, 0, monalisaImage.height - 1);
        
        r = monalisaImage.pixels[(monaY_R * monalisaImage.width + monaX_R) * 4];
        g = monalisaImage.pixels[(monaY_G * monalisaImage.width + monaX_G) * 4 + 1];
        b = monalisaImage.pixels[(monaY_B * monalisaImage.width + monaX_B) * 4 + 2];
      } else {
        let monaX = floor(map(s.gridX, 0, gridCols - 1, regionOffsetX, regionOffsetX + regionWidth - 1));
        let monaY = floor(map(s.gridY, 0, gridRows - 1, regionOffsetY, regionOffsetY + regionHeight - 1));
        
        let pixelIndex = (monaY * monalisaImage.width + monaX) * 4;
        
        r = monalisaImage.pixels[pixelIndex];
        g = monalisaImage.pixels[pixelIndex + 1];
        b = monalisaImage.pixels[pixelIndex + 2];
      }
      
      translate(glitchOffsetX, glitchOffsetY, glitchOffsetZ);
      
      fill(r, g, b, circleOpacity);
      noStroke();
      
      let rectProgress = map(sizePercent, 0.5, 1.0, 0, 1);
      rectProgress = constrain(rectProgress, 0, 1);
      
      if (rectProgress > 0.5) {
        rectMode(CENTER);
        let rectWidth = lerp(sphereSize, cellWidth, rectProgress);
        let rectHeight = lerp(sphereSize, cellHeight, rectProgress);
        rect(0, 0, rectWidth, rectHeight);
      } else {
        circle(0, 0, sphereSize);
      }
      
      pop();
    }
  }

  push();
  fill(0, 255, 255);
  noStroke();
  textSize(16);
  textAlign(LEFT, TOP);
  text("FPS: " + floor(frameRate()), -width / 2 + 10, -height / 2 + 10);
  pop();
}

function gotFaces(results) {
  faces = results;
}

function getFaceCenter(face) {
  let sumX = 0;
  let sumY = 0;
  let keypoints = face.keypoints;

  for (let i = 0; i < keypoints.length; i++) {
    sumX += keypoints[i].x;
    sumY += keypoints[i].y;
  }

  return {
    x: sumX / keypoints.length,
    y: sumY / keypoints.length,
  };
}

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

function getClosestFaceToCenter(faces) {
  if (faces.length === 0) return null;
  if (faces.length === 1) return faces[0];
  
  let videoCenterX = 160;
  let videoCenterY = 120;
  let minDistance = Infinity;
  let closestFace = null;
  
  for (let face of faces) {
    let center = getFaceCenterSampled(face, 117);
    
    let distance = (center.x - videoCenterX) ** 2 + (center.y - videoCenterY) ** 2;
    
    if (distance < minDistance) {
      minDistance = distance;
      closestFace = face;
    }
  }
  
  return closestFace;
}

function getFaceBoundingBox(face) {
  let keypoints = face.keypoints;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  
  for (let i = 0; i < keypoints.length; i++) {
    if (keypoints[i].x < minX) minX = keypoints[i].x;
    if (keypoints[i].x > maxX) maxX = keypoints[i].x;
    if (keypoints[i].y < minY) minY = keypoints[i].y;
    if (keypoints[i].y > maxY) maxY = keypoints[i].y;
  }
  
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  };
}


function initializeTVNoise() {
  tvNoise = new Tone.Noise("white");
  
  noiseFilter = new Tone.Filter({
    type: "bandpass",
    frequency: 2000,
    Q: 0.5,
  });
  
  const noiseGain = new Tone.Gain(0.1);
  
  noiseEnvelope = new Tone.AmplitudeEnvelope({
    attack: 0.02,
    decay: 0.1,
    sustain: 0.3,
    release: 0.15
  });
  
  tvNoise.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(noiseEnvelope);
  noiseEnvelope.toDestination();
  
  tvNoise.volume.value = -20;
}

async function playTVStaticNoise() {
  await Tone.start();
  
  if (tvNoise.state !== "started") {
    tvNoise.start();
  }
  
  noiseEnvelope.triggerAttackRelease(0.3);
}

function initializeOrgan() {
  organReverb = new Tone.Reverb({
    decay: 8,
    preDelay: 0.1,
    wet: 0.7
  }).toDestination();
  
  organSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: {
      type: "sine"
    },
    envelope: {
      attack: 2,
      decay: 1,
      sustain: 0.8,
      release: 4
    },
    volume: -15
  }).connect(organReverb);
}

async function playOrgan() {
  await Tone.start();
  
  const chords = [
    ["C3", "E3", "G3"],
    ["F3", "A3", "C4"],
    ["G3", "B3", "D4"],
    ["C3", "E3", "G3"]
  ];
  
  let chordIndex = 0;
  
  organSynth.triggerAttack(chords[chordIndex]);
  
  organSynth.chordInterval = setInterval(() => {
    organSynth.triggerRelease(chords[chordIndex]);
    
    chordIndex = (chordIndex + 1) % chords.length;
    
    setTimeout(() => {
      organSynth.triggerAttack(chords[chordIndex]);
    }, 500);
    
  }, 8000);
}

function stopOrgan() {
  if (organSynth && organSynth.chordInterval) {
    clearInterval(organSynth.chordInterval);
    organSynth.chordInterval = null;
    
    organSynth.releaseAll();
  }
}

function initializeFireflies() {
  fireflies = [];
  let numFireflies = 80;
  
  let frameWidth = 750;
  let frameHeight = 1119;
  let margin = 500;
  
  for (let i = 0; i < numFireflies; i++) {
    let spawnArea = random();
    let x, y;
    
    if (spawnArea < 0.3) {
      x = random(-frameWidth/2 - margin, frameWidth/2 + margin);
      y = random(-frameHeight/2 - margin, -frameHeight/2 + margin);
    } else if (spawnArea < 0.55) {
      x = random(frameWidth/2 - margin, frameWidth/2 + margin);
      y = random(-frameHeight/2 - margin, frameHeight/2 + margin);
    } else if (spawnArea < 0.8) {
      x = random(-frameWidth/2 - margin, -frameWidth/2 + margin);
      y = random(-frameHeight/2 - margin, frameHeight/2 + margin);
    } else {
      x = random(-frameWidth/2 - margin, frameWidth/2 + margin);
      y = random(frameHeight/2 - margin, frameHeight/2 + margin);
    }
    
    fireflies.push({
      x: x,
      y: y,
      z: random(-350, -250),
      vx: 0,
      vy: 0,
      vz: 0,
      brightness: random(0.5, 1.0),
      phase: random(TWO_PI),
      size: random(3, 8)
    });
  }
}

function updateFireflies() {
  let frameWidth = 750;
  let frameHeight = 1119;
  let margin = 250;
  
  for (let fly of fireflies) {
    let noiseScale = 0.003;
    let noiseX = fly.x * noiseScale;
    let noiseY = fly.y * noiseScale;

    let angle = noise(noiseX, noiseY, noiseOffset) * TWO_PI * 2;
    
    let baseUpward = -0.5;
    let baseX = 0;
    
    let forceX = cos(angle) * 0.3 + baseX;
    let forceY = sin(angle) * 0.3 + baseUpward;
    let forceZ = (noise(noiseX + 100, noiseY + 100, noiseOffset) - 0.5) * 0.2;
    
    fly.vx += forceX;
    fly.vy += forceY;
    fly.vz += forceZ;
    
    fly.vx *= 0.95;
    fly.vy *= 0.95;
    fly.vz *= 0.95;
    
    fly.x += fly.vx;
    fly.y += fly.vy;
    fly.z += fly.vz;
    
    if (fly.y < -frameHeight/2 - margin) {
      fly.y = frameHeight/2 + margin;
      fly.x = random(-frameWidth/2 - margin, frameWidth/2 + margin);
    }
    if (fly.x < -frameWidth/2 - margin) {
      fly.x = frameWidth/2 + margin;
    }
    if (fly.x > frameWidth/2 + margin) {
      fly.x = -frameWidth/2 - margin;
    }
    if (fly.z < -400) fly.z = -200;
    if (fly.z > -200) fly.z = -400;
    
    fly.phase += 0.1;
  }
}

function drawFireflies(opacity) {
  push();
  translate(0, 0, -300);
  
  for (let fly of fireflies) {
    push();
    translate(fly.x, fly.y, fly.z + 300);
    
    let flicker = (sin(fly.phase) + 1) / 2;
    let alpha = fly.brightness * flicker * 255 * opacity;
    
    noStroke();
    fill(255, 255, 150, alpha * 0.3);
    circle(0, 0, fly.size * 3);
    
    fill(255, 255, 200, alpha);
    circle(0, 0, fly.size);
    
    pop();
  }
  
  pop();
}

function drawLetterS(x, y, w, h, sw) {
  rect(x, y - h/2, w, sw);
  rect(x, y - h/2, sw, h/2 - sw/2);
  rect(x, y - sw/2, w, sw);
  rect(x + w - sw, y, sw, h/2 - sw/2);
  rect(x, y + h/2 - sw, w, sw);
}

function drawLetterT(x, y, w, h, sw) {
  rect(x, y - h/2, w, sw);
  rect(x + w/2 - sw/2, y - h/2, sw, h);
}

function drawLetterE(x, y, w, h, sw) {
  rect(x, y - h/2, sw, h);
  rect(x, y - h/2, w, sw);
  rect(x, y - sw/2, w, sw);
  rect(x, y + h/2 - sw, w, sw);
}

function drawLetterP(x, y, w, h, sw) {
  rect(x, y - h/2, sw, h);
  rect(x, y - h/2, w, sw);
  rect(x + w - sw, y - h/2, sw, h/2);
  rect(x, y - sw/2, w, sw);
}

function drawLetterB(x, y, w, h, sw) {
  rect(x, y - h/2, sw, h);
  rect(x, y - h/2, w, sw);
  rect(x, y - sw/2, w, sw);
  rect(x, y + h/2 - sw, w, sw);
  rect(x + w - sw, y - h/2, sw, h/2 - sw/2);
  rect(x + w - sw, y, sw, h/2 - sw/2);
}

function drawLetterA(x, y, w, h, sw) {
  rect(x, y - h/2, w, sw);
  rect(x, y - h/2, sw, h);
  rect(x + w - sw, y - h/2, sw, h);
  rect(x, y - sw/2, w, sw);
}

function drawLetterC(x, y, w, h, sw) {
  rect(x, y - h/2, w, sw);
  rect(x, y - h/2, sw, h);
  rect(x, y + h/2 - sw, w, sw);
}

function drawLetterK(x, y, w, h, sw) {
  rect(x, y - h/2, sw, h);
  push();
  translate(x + sw, y - h/4);
  rotate(-PI/4);
  rect(0, 0, h/2.5, sw);
  pop();
  push();
  translate(x + sw, y + h/4);
  rotate(PI/4);
  rect(0, 0, h/2.5, sw);
  pop();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  
  let ratio = width / height;
  let gridNumber = floor(ratio * 1000);
  
  gridCols = floor(sqrt(gridNumber * ratio));
  gridRows = floor(gridCols / ratio);
  
  if (gridCols < 5) gridCols = 5;
  if (gridRows < 5) gridRows = 5;
  
  cellWidth = width / gridCols;
  cellHeight = height / gridRows;
  
  spheres = [];
  for (let i = 0; i < gridCols; i++) {
    for (let j = 0; j < gridRows; j++) {
      spheres.push({
        gridX: i,
        gridY: j,
        x: 0,
        y: 0,
        z: 0
      });
    }
  }
}
