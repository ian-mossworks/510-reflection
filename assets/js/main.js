import '../scss/styles.scss';
import { Modal } from 'bootstrap';
import FACTORS from '../data/factors.json';
import THOUGHTS from '../data/thoughts.json';

const BASE_THOUGHT_COUNT = 10;
const EXTRA_THOUGHTS_AT_MAX = 14;
const MIN_THOUGHT_SPEED = 30;
const MAX_THOUGHT_SPEED = 120;
const CURSOR_PULL = 260;
const CURSOR_PULL_RADIUS = 280;
const THOUGHT_RETURN_DELAY = 4000;
const NEW_THOUGHT_INTERVAL = 0.4;

const ANXIETY_PER_FIND = 0.06;
const QUICK_FIND_BONUS = 0.1;
const QUICK_FIND_SECONDS = 8; 
const CALM_DOWN_PER_SECOND = 0.01;
const SPEED_BOOST_AT_MAX = 1.5; 
const SWERVINESS = 10;
const FACTOR_WANDER_AT_MAX = 70;

const gameArea = document.getElementById('game');
const lettersContainer = document.getElementById('letters');
const anxietyMeter = document.getElementById('anxietyMeter');
const anxietyBar = document.getElementById('anxietyBar');
const winStats = document.getElementById('winStats');
const welcomeModalElement = document.getElementById('welcomeModal');
const winModalElement = document.getElementById('winModal');
const winModal = new Modal(winModalElement);

let thoughts = [];
let factors = [];
let foundCount = 0;
let intrusiveCount = 0;
let roundStartTime = 0;
let lastFindTime = 0;
let isPlaying = false;
let anxietyTarget = 0;
let anxiety = 0;
let secondsUntilNextThought = 0;
const cursor = { x: -9999, y: -9999 };

const randomBetween = (min, max) => Math.random() * (max - min) + min;
const randomItem = (list) => list[Math.floor(Math.random() * list.length)];
const shuffle = (list) => [...list].sort(() => Math.random() - 0.5);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const formatTime = (ms) => {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
};

const buildLetters = () => {
  lettersContainer.innerHTML = FACTORS
    .map(({ letter, name }) => `<span class="nav-letter" title="${name}">${letter}</span>`)
    .join('');
  return [...lettersContainer.children];
};

const raiseAnxiety = () => {
  const now = Date.now();
  const secondsSinceLastFind = (now - lastFindTime) / 1000;
  const quickness = clamp(1 - secondsSinceLastFind / QUICK_FIND_SECONDS, 0, 1); // 1 = instant, 0 = slow
  anxietyTarget = Math.min(1, anxietyTarget + ANXIETY_PER_FIND + quickness * QUICK_FIND_BONUS);
  lastFindTime = now;
};

const lowerAnxiety = (amount) => {
  anxietyTarget = Math.max(0, anxietyTarget - amount);
};

const wantedThoughtCount = () => BASE_THOUGHT_COUNT + Math.round(anxiety * EXTRA_THOUGHTS_AT_MAX);

const updateAnxiety = (seconds) => {
  lowerAnxiety(CALM_DOWN_PER_SECOND * seconds);
  anxiety += (anxietyTarget - anxiety) * Math.min(1, seconds * 3);

  secondsUntilNextThought -= seconds;
  if (thoughts.length < wantedThoughtCount() && secondsUntilNextThought <= 0) {
    spawnThought({ fromEdge: true });
    secondsUntilNextThought = NEW_THOUGHT_INTERVAL;
  }
};

const meterColor = () => {
  if (anxiety < 0.4) return 'bg-success';
  if (anxiety < 0.7) return 'bg-warning';
  return 'bg-danger';
};

const updateMeter = () => {
  const percent = Math.round(anxiety * 100);
  anxietyBar.style.width = `${percent}%`;
  anxietyBar.className = `progress-bar ${meterColor()}`;
  anxietyMeter.setAttribute('aria-valuenow', percent);
};

const EDGE_GAP = 8;

const randomOffsetInCell = (cellSize, elementSize) =>
  randomBetween(EDGE_GAP, Math.max(EDGE_GAP, cellSize - elementSize - EDGE_GAP));

const placeFactors = (letterElements) => {
  const columns = gameArea.clientWidth > 700 ? 5 : 2;
  const rows = Math.ceil(FACTORS.length / columns);
  const cellWidth = gameArea.clientWidth / columns;
  const cellHeight = gameArea.clientHeight / rows;

  const factorsWithLetters = FACTORS.map((factor, index) => ({ ...factor, letterElement: letterElements[index] }));

  factors = shuffle(factorsWithLetters).map(({ letter, name, letterElement }, slot) => {
    const element = document.createElement('div');
    element.className = 'factor';
    element.innerHTML = `<span class="letter">${letter}</span><span>${name}</span>`;
    gameArea.appendChild(element);

    const column = slot % columns;
    const row = Math.floor(slot / columns);
    element.style.left = `${column * cellWidth + randomOffsetInCell(cellWidth, element.offsetWidth)}px`;
    element.style.top = `${row * cellHeight + randomOffsetInCell(cellHeight, element.offsetHeight)}px`;

    const factor = {
      element,
      found: false,
      wobbleX: randomBetween(0, Math.PI * 2),
      wobbleY: randomBetween(0, Math.PI * 2),
      wobbleSpeedX: randomBetween(0.5, 1.2),
      wobbleSpeedY: randomBetween(0.5, 1.2),
    };

    element.addEventListener('click', () => {
      if (factor.found || !isPlaying) return;
      factor.found = true;
      element.classList.add('found');
      letterElement.classList.add('filled');
      foundCount++;
      raiseAnxiety();
      if (foundCount === FACTORS.length) win();
    });

    return factor;
  });
};

const moveFactors = (seconds) => {
  const wanderDistance = anxiety * FACTOR_WANDER_AT_MAX;
  const pace = 1 + anxiety * 3;
  const shakeAmount = Math.max(0, anxiety - 0.6) * 12;
  const shake = () => (shakeAmount ? randomBetween(-shakeAmount, shakeAmount) : 0);

  factors
    .filter((factor) => !factor.found)
    .forEach((factor) => {
      factor.wobbleX += seconds * factor.wobbleSpeedX * pace;
      factor.wobbleY += seconds * factor.wobbleSpeedY * pace;
      const offsetX = Math.sin(factor.wobbleX) * wanderDistance + shake();
      const offsetY = Math.cos(factor.wobbleY) * wanderDistance + shake();
      factor.element.style.translate = `${offsetX}px ${offsetY}px`;
    });
};

const randomVelocity = () => {
  const angle = randomBetween(0, Math.PI * 2);
  const speed = randomBetween(MIN_THOUGHT_SPEED, MAX_THOUGHT_SPEED * 0.6);
  return { velocityX: Math.cos(angle) * speed, velocityY: Math.sin(angle) * speed };
};

const maxPosition = (thought) => ({
  maxX: gameArea.clientWidth - thought.width,
  maxY: gameArea.clientHeight - thought.height,
});

const randomPosition = (thought) => {
  const { maxX, maxY } = maxPosition(thought);
  return { x: randomBetween(0, maxX), y: randomBetween(0, maxY) };
};

const randomEdgePosition = (thought) => {
  const { maxX, maxY } = maxPosition(thought);
  return randomItem([
    { x: randomBetween(0, maxX), y: 0 },
    { x: maxX, y: randomBetween(0, maxY) },
    { x: randomBetween(0, maxX), y: maxY },
    { x: 0, y: randomBetween(0, maxY) },
  ]);
};

const spawnThought = ({ fromEdge = false } = {}) => {
  const element = document.createElement('div');
  element.className = 'thought cleared';
  element.textContent = randomItem(THOUGHTS);
  gameArea.appendChild(element);

  const thought = { element, width: element.offsetWidth, height: element.offsetHeight };
  Object.assign(thought, fromEdge ? randomEdgePosition(thought) : randomPosition(thought), randomVelocity());
  thoughts.push(thought);

  setTimeout(() => element.classList.remove('cleared'), 30);
  element.addEventListener('click', () => noticeThought(thought));
};

const noticeThought = (thought) => {
  thought.element.classList.add('cleared');
  intrusiveCount++;
  setTimeout(() => returnThought(thought), THOUGHT_RETURN_DELAY);
};

const returnThought = (thought) => {
  if (!thoughts.includes(thought)) return;

  if (thoughts.length > wantedThoughtCount()) {
    thoughts = thoughts.filter((other) => other !== thought);
    thought.element.remove();
    return;
  }

  Object.assign(thought, randomPosition(thought), randomVelocity());
  thought.element.classList.remove('cleared');
};

const pullTowardCursor = (thought, strength, seconds) => {
  const distanceX = cursor.x - (thought.x + thought.width / 2);
  const distanceY = cursor.y - (thought.y + thought.height / 2);
  const distance = Math.hypot(distanceX, distanceY);
  if (distance < 1 || distance > CURSOR_PULL_RADIUS) return;

  thought.velocityX += (distanceX / distance) * strength * seconds;
  thought.velocityY += (distanceY / distance) * strength * seconds;
};

const swerve = (thought, seconds) => {
  let turnAngle = (Math.random() - 0.5) * SWERVINESS * anxiety * seconds;
  if (Math.random() < anxiety * seconds) turnAngle += randomBetween(-Math.PI / 2, Math.PI / 2);

  const cos = Math.cos(turnAngle);
  const sin = Math.sin(turnAngle);
  const { velocityX, velocityY } = thought;
  thought.velocityX = velocityX * cos - velocityY * sin;
  thought.velocityY = velocityX * sin + velocityY * cos;
};

// Keeps speed within limits so thoughts never stop or fly off
const limitSpeed = (thought, minSpeed, maxSpeed) => {
  const speed = Math.hypot(thought.velocityX, thought.velocityY) || 1;
  const scale = clamp(speed, minSpeed, maxSpeed) / speed;
  thought.velocityX *= scale;
  thought.velocityY *= scale;
};

const bounceOffEdges = (thought) => {
  const { maxX, maxY } = maxPosition(thought);
  if (thought.x < 0)    { thought.x = 0;    thought.velocityX = Math.abs(thought.velocityX); }
  if (thought.x > maxX) { thought.x = maxX; thought.velocityX = -Math.abs(thought.velocityX); }
  if (thought.y < 0)    { thought.y = 0;    thought.velocityY = Math.abs(thought.velocityY); }
  if (thought.y > maxY) { thought.y = maxY; thought.velocityY = -Math.abs(thought.velocityY); }
};

const moveThoughts = (seconds) => {
  const speedBoost = 1 + anxiety * SPEED_BOOST_AT_MAX;

  thoughts.forEach((thought) => {
    pullTowardCursor(thought, CURSOR_PULL * speedBoost, seconds);
    swerve(thought, seconds);
    limitSpeed(thought, MIN_THOUGHT_SPEED * speedBoost, MAX_THOUGHT_SPEED * speedBoost);

    thought.x += thought.velocityX * seconds;
    thought.y += thought.velocityY * seconds;
    bounceOffEdges(thought);

    thought.element.style.transform = `translate(${thought.x}px, ${thought.y}px)`;
  });
};

let lastFrameTime = performance.now();

const animate = (now) => {
  const seconds = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;

  if (isPlaying) updateAnxiety(seconds);
  moveThoughts(seconds);
  moveFactors(seconds);
  updateMeter();

  requestAnimationFrame(animate);
};

const startGame = () => {
  gameArea.querySelectorAll('.factor, .thought').forEach((element) => element.remove());
  thoughts = [];
  foundCount = 0;
  intrusiveCount = 0;
  anxiety = 0;
  anxietyTarget = 0;

  placeFactors(buildLetters());
  for (let i = 0; i < BASE_THOUGHT_COUNT; i++) spawnThought();

  roundStartTime = Date.now();
  lastFindTime = roundStartTime;
  isPlaying = true;
};

const win = () => {
  isPlaying = false;
  const time = formatTime(Date.now() - roundStartTime);
  winStats.innerHTML =
    `Time: <strong>${time}</strong><br>Intrusive thoughts engaged with: <strong>${intrusiveCount}</strong>`;
  winModal.show();
};

gameArea.addEventListener('mousemove', (event) => {
  const bounds = gameArea.getBoundingClientRect();
  cursor.x = event.clientX - bounds.left;
  cursor.y = event.clientY - bounds.top;
});

gameArea.addEventListener('mouseleave', () => {
  cursor.x = -9999;
  cursor.y = -9999;
});

welcomeModalElement.addEventListener('hidden.bs.modal', startGame, { once: true });
winModalElement.addEventListener('hidden.bs.modal', startGame);

buildLetters();
new Modal(welcomeModalElement).show();
requestAnimationFrame(animate);