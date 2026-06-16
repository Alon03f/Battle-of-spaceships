'use strict';

const CANVAS = document.getElementById('gameCanvas');
const CTX = CANVAS.getContext('2d');
const START_SCREEN = document.getElementById('startScreen');
const GAME_OVER_SCREEN = document.getElementById('gameOverScreen');

const GAME_STATE = {
    MENU: 'menu',
    PLAYING: 'playing',
    GAME_OVER: 'game_over'
};

const POWER_UP_TYPES = {
    RAPID_FIRE: 'rapid_fire',
    SHIELD: 'shield',
    SLOW_MOTION: 'slow_motion',
    HEAL: 'heal',
    MULTI_SHOT: 'multi_shot'
};

const POWER_UP_PROPERTIES = {
    rapid_fire: { label: 'Rapid Fire', color: '#ffaa00', icon: '⚡' },
    shield: { label: 'Shield', color: '#00ccff', icon: '🛡️' },
    slow_motion: { label: 'Slow', color: '#ff66aa', icon: '⏱️' },
    heal: { label: 'Heal', color: '#00ff88', icon: '❤️' },
    multi_shot: { label: 'Multi', color: '#ff6600', icon: '⚔️' }
};

let gameState = GAME_STATE.MENU;
let score = 0;
let bestScore = parseInt(localStorage.getItem('stellarDefenderBest'), 10) || 0;
let wave = 1;
let killCount = 0;
let level = 1;
let frameCount = 0;
let fpsCounter = 0;
let lastFpsTime = Date.now();
let lastFrameTime = performance.now();

let mouseX = CANVAS.width / 2;
let mouseY = CANVAS.height / 2;

const player = {
    x: 0,
    y: 0,
    radius: 15,
    health: 100,
    maxHealth: 100,
    vx: 0,
    vy: 0,
    speed: 6,
    rotation: 0,
    fireRate: 0.14,
    fireCooldown: 0,
    activePowerUps: {},
    powerUpInventory: {}
};

const projectiles = [];
const enemies = [];
const particles = [];
const pickups = [];

function resizeCanvas() {
    CANVAS.width = window.innerWidth;
    CANVAS.height = window.innerHeight;
    player.x = CANVAS.width / 2;
    player.y = CANVAS.height / 2;
}

function updateUI() {
    document.getElementById('score').textContent = `SCORE: ${score}`;
    document.getElementById('bestScore').textContent = bestScore;
    document.getElementById('level').textContent = level;
    document.getElementById('kills').textContent = killCount;
    document.getElementById('wave').textContent = wave;
    document.getElementById('enemyCount').textContent = enemies.length;
    document.getElementById('healthValue').textContent = Math.max(0, Math.ceil(player.health));
    document.getElementById('healthFill').style.width = `${(Math.max(0, player.health) / player.maxHealth) * 100}%`;
    document.getElementById('fps').textContent = fpsCounter;

    const powerUpContainer = document.getElementById('powerUps');
    powerUpContainer.innerHTML = '';

    const activeHeader = document.createElement('div');
    activeHeader.style.fontSize = '0.8em';
    activeHeader.style.marginBottom = '6px';
    activeHeader.style.color = '#aaffcc';
    activeHeader.textContent = 'ACTIVE';
    powerUpContainer.appendChild(activeHeader);

    let hasActive = false;
    for (const [type, duration] of Object.entries(player.activePowerUps)) {
        if (duration > 0) {
            hasActive = true;
            const indicator = document.createElement('div');
            indicator.className = 'powerup-indicator active';
            const props = POWER_UP_PROPERTIES[type] || { icon: '❖', color: '#00ff88' };
            indicator.style.borderColor = props.color;
            indicator.style.color = props.color;
            indicator.innerHTML = `${props.icon}<br>${Math.ceil(duration)}s`;
            powerUpContainer.appendChild(indicator);
        }
    }

    if (!hasActive) {
        const emptyLabel = document.createElement('div');
        emptyLabel.style.fontSize = '0.8em';
        emptyLabel.style.color = '#777';
        emptyLabel.style.marginBottom = '10px';
        emptyLabel.textContent = 'No active boosts';
        powerUpContainer.appendChild(emptyLabel);
    }

    const inventoryHeader = document.createElement('div');
    inventoryHeader.style.fontSize = '0.8em';
    inventoryHeader.style.marginTop = '10px';
    inventoryHeader.style.marginBottom = '6px';
    inventoryHeader.style.color = '#aaffcc';
    inventoryHeader.textContent = 'INVENTORY';
    powerUpContainer.appendChild(inventoryHeader);

    let hasInventory = false;
    for (const [type, count] of Object.entries(player.powerUpInventory)) {
        if (count > 0) {
            hasInventory = true;
            const indicator = document.createElement('div');
            indicator.className = 'powerup-indicator';
            const props = POWER_UP_PROPERTIES[type] || { icon: '❖', color: '#00ff88' };
            indicator.style.borderColor = props.color;
            indicator.style.color = props.color;
            indicator.innerHTML = `${props.icon}<br>${count}`;
            powerUpContainer.appendChild(indicator);
        }
    }

    if (!hasInventory) {
        const emptyLabel = document.createElement('div');
        emptyLabel.style.fontSize = '0.8em';
        emptyLabel.style.color = '#777';
        emptyLabel.textContent = 'Collect pickups to use space';
        powerUpContainer.appendChild(emptyLabel);
    }
}

function updateFPS() {
    const now = Date.now();
    if (now - lastFpsTime >= 1000) {
        fpsCounter = frameCount;
        frameCount = 0;
        lastFpsTime = now;
    }
    frameCount++;
}

function createParticles(x, y, count = 10, color = '#00ff88') {
    for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count;
        const speed = 3 + Math.random() * 4;

        particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 60,
            maxLife: 60,
            color,
            radius: 2 + Math.random() * 2
        });
    }
}

function spawnPickup(x, y) {
    if (Math.random() < 0.3) {
        const types = Object.values(POWER_UP_TYPES);
        pickups.push({
            x,
            y,
            type: types[Math.floor(Math.random() * types.length)],
            radius: 10,
            vx: (Math.random() - 0.5) * 2,
            vy: (Math.random() - 0.5) * 2,
            life: 300
        });
    }
}

function playerShoot() {
    if (player.fireCooldown <= 0) {
        const angle = Math.atan2(mouseY - player.y, mouseX - player.x);
        const speed = 8;
        const shotCount = player.activePowerUps[POWER_UP_TYPES.MULTI_SHOT] > 0 ? 3 : 1;

        for (let i = 0; i < shotCount; i++) {
            const offset = shotCount === 1 ? 0 : (i - 1) * 0.3;
            projectiles.push({
                x: player.x + Math.cos(angle) * 20,
                y: player.y + Math.sin(angle) * 20,
                vx: Math.cos(angle + offset) * speed,
                vy: Math.sin(angle + offset) * speed,
                radius: 4,
                damage: 25,
                age: 0
            });
        }

        let fireRate = player.fireRate;
        if (player.activePowerUps[POWER_UP_TYPES.RAPID_FIRE] > 0) {
            fireRate *= 0.35;
        }

        player.fireCooldown = fireRate;
    }
}

function activatePowerUp(type) {
    if (type === POWER_UP_TYPES.HEAL) {
        player.health = Math.min(player.maxHealth, player.health + 35);
        createParticles(player.x, player.y, 20, '#00ff88');
        return;
    }

    const duration = 5;
    if (player.activePowerUps[type] === undefined) {
        player.activePowerUps[type] = 0;
    }

    player.activePowerUps[type] = Math.min(player.activePowerUps[type] + duration, 12);
    const color = type === POWER_UP_TYPES.SHIELD ? '#00ccff'
        : type === POWER_UP_TYPES.RAPID_FIRE ? '#ffaa00'
        : type === POWER_UP_TYPES.MULTI_SHOT ? '#ff6600'
        : '#ff66aa';

    createParticles(player.x, player.y, 18, color);
}

function useStoredPowerUp() {
    const orderedTypes = [
        POWER_UP_TYPES.SHIELD,
        POWER_UP_TYPES.RAPID_FIRE,
        POWER_UP_TYPES.MULTI_SHOT,
        POWER_UP_TYPES.SLOW_MOTION,
        POWER_UP_TYPES.HEAL
    ];

    for (const type of orderedTypes) {
        if (player.powerUpInventory[type] > 0) {
            player.powerUpInventory[type] -= 1;
            activatePowerUp(type);
            return;
        }
    }
}

function spawnWave() {
    const enemyCount = 3 + Math.floor(wave * 1.5);

    for (let i = 0; i < enemyCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const distance = CANVAS.width > CANVAS.height ? CANVAS.width / 2 : CANVAS.height / 2;
        const x = player.x + Math.cos(angle) * distance;
        const y = player.y + Math.sin(angle) * distance;

        let enemyType = 'basic';
        if (Math.random() < wave * 0.1 && wave > 2) {
            enemyType = 'heavy';
        }
        if (Math.random() < wave * 0.05 && wave > 4) {
            enemyType = 'fast';
        }

        enemies.push({
            x,
            y,
            type: enemyType,
            health: enemyType === 'heavy' ? 60 : (enemyType === 'fast' ? 20 : 30),
            maxHealth: enemyType === 'heavy' ? 60 : (enemyType === 'fast' ? 20 : 30),
            radius: enemyType === 'heavy' ? 12 : (enemyType === 'fast' ? 8 : 10),
            speed: enemyType === 'fast' ? 2.5 : 1.5,
            vx: 0,
            vy: 0,
            shootCounter: 0
        });
    }
}

function update() {
    const now = performance.now();
    const dt = Math.min((now - lastFrameTime) / 1000, 0.033);
    lastFrameTime = now;

    for (const type in player.activePowerUps) {
        if (player.activePowerUps[type] > 0) {
            player.activePowerUps[type] = Math.max(0, player.activePowerUps[type] - dt);
        }
    }

    player.x += (mouseX - player.x) * 0.15;
    player.y += (mouseY - player.y) * 0.15;

    const margin = 30;
    player.x = Math.max(margin, Math.min(CANVAS.width - margin, player.x));
    player.y = Math.max(margin, Math.min(CANVAS.height - margin, player.y));

    player.fireCooldown = Math.max(0, player.fireCooldown - dt);

    for (let i = projectiles.length - 1; i >= 0; i--) {
        const proj = projectiles[i];
        proj.x += proj.vx;
        proj.y += proj.vy;
        proj.age += 1;

        if (proj.x < -50 || proj.x > CANVAS.width + 50 || proj.y < -50 || proj.y > CANVAS.height + 50) {
            projectiles.splice(i, 1);
            continue;
        }

        for (let j = enemies.length - 1; j >= 0; j--) {
            const enemy = enemies[j];
            const dx = proj.x - enemy.x;
            const dy = proj.y - enemy.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < proj.radius + enemy.radius) {
                enemy.health -= proj.damage;
                createParticles(proj.x, proj.y, 5, '#ffaa00');
                projectiles.splice(i, 1);

                if (enemy.health <= 0) {
                    score += enemy.type === 'heavy' ? 200 : (enemy.type === 'fast' ? 150 : 100);
                    killCount += 1;
                    createParticles(enemy.x, enemy.y, 20, '#ff6600');
                    spawnPickup(enemy.x, enemy.y);
                    enemies.splice(j, 1);
                }

                break;
            }
        }
    }

    for (let i = enemies.length - 1; i >= 0; i--) {
        const enemy = enemies[i];
        const dx = player.x - enemy.x;
        const dy = player.y - enemy.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 0) {
            enemy.vx = (dx / dist) * enemy.speed;
            enemy.vy = (dy / dist) * enemy.speed;
        } else {
            enemy.vx = 0;
            enemy.vy = 0;
        }

        if (player.activePowerUps[POWER_UP_TYPES.SLOW_MOTION] > 0) {
            enemy.vx *= 0.4;
            enemy.vy *= 0.4;
        }

        enemy.x += enemy.vx;
        enemy.y += enemy.vy;

        if (dist < player.radius + enemy.radius) {
            const damage = 20;

            if (player.activePowerUps[POWER_UP_TYPES.SHIELD] > 0) {
                player.activePowerUps[POWER_UP_TYPES.SHIELD] = 0;
                createParticles(player.x, player.y, 30, '#00ccff');
                enemies.splice(i, 1);
            } else {
                player.health -= damage;
                createParticles(player.x, player.y, 15, '#ff3366');
                if (player.health <= 0) {
                    endGame();
                }
            }
        }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
        const particle = particles[i];
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.vy += 0.1;
        particle.life -= 1;
        particle.vx *= 0.98;

        if (particle.life <= 0) {
            particles.splice(i, 1);
        }
    }

    for (let i = pickups.length - 1; i >= 0; i--) {
        const pickup = pickups[i];
        pickup.x += pickup.vx;
        pickup.y += pickup.vy;
        pickup.vx *= 0.98;
        pickup.vy *= 0.98;
        pickup.life -= 1;

        const dx = player.x - pickup.x;
        const dy = player.y - pickup.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < player.radius + pickup.radius) {
            if (!player.powerUpInventory[pickup.type]) {
                player.powerUpInventory[pickup.type] = 0;
            }
            player.powerUpInventory[pickup.type] += 1;
            score += 50;
            createParticles(pickup.x, pickup.y, 15, '#ffff00');
            pickups.splice(i, 1);
        } else if (pickup.life <= 0) {
            pickups.splice(i, 1);
        }
    }

    if (enemies.length === 0 && pickups.length === 0) {
        wave += 1;
        level = Math.floor(wave / 2) + 1;
        score += 500 * wave;
        spawnWave();
    }
}

function draw() {
    CTX.fillStyle = 'rgba(10, 14, 39, 0.3)';
    CTX.fillRect(0, 0, CANVAS.width, CANVAS.height);

    CTX.fillStyle = 'rgba(100, 150, 255, 0.1)';
    for (let i = 0; i < 5; i++) {
        const starX = (performance.now() * 0.01 + i * 100) % CANVAS.width;
        CTX.fillRect(starX, 100, 2, 2);
    }

    enemies.forEach((enemy) => {
        const rotation = Math.atan2(player.y - enemy.y, player.x - enemy.x);

        if (enemy.type === 'heavy') {
            CTX.save();
            CTX.translate(enemy.x, enemy.y);
            CTX.rotate(rotation);
            CTX.fillStyle = '#ff3366';
            CTX.fillRect(-enemy.radius, -enemy.radius, enemy.radius * 2, enemy.radius * 2);
            CTX.strokeStyle = '#ff6688';
            CTX.lineWidth = 2;
            CTX.strokeRect(-enemy.radius, -enemy.radius, enemy.radius * 2, enemy.radius * 2);
            CTX.restore();
        } else if (enemy.type === 'fast') {
            CTX.save();
            CTX.translate(enemy.x, enemy.y);
            CTX.rotate(rotation);
            CTX.fillStyle = '#ffaa00';
            CTX.beginPath();
            CTX.moveTo(enemy.radius, 0);
            CTX.lineTo(-enemy.radius, -enemy.radius);
            CTX.lineTo(-enemy.radius, enemy.radius);
            CTX.closePath();
            CTX.fill();
            CTX.restore();
        } else {
            CTX.fillStyle = '#ff6600';
            CTX.beginPath();
            CTX.arc(enemy.x, enemy.y, enemy.radius, 0, Math.PI * 2);
            CTX.fill();
            CTX.strokeStyle = '#ffaa00';
            CTX.lineWidth = 2;
            CTX.stroke();
        }

        CTX.fillStyle = '#ff3366';
        CTX.fillRect(enemy.x - enemy.radius, enemy.y - enemy.radius - 8, enemy.radius * 2, 4);
        CTX.fillStyle = '#00ff88';
        CTX.fillRect(enemy.x - enemy.radius, enemy.y - enemy.radius - 8, (enemy.health / enemy.maxHealth) * enemy.radius * 2, 4);
    });

    projectiles.forEach((proj) => {
        CTX.fillStyle = '#00ff88';
        CTX.beginPath();
        CTX.arc(proj.x, proj.y, proj.radius, 0, Math.PI * 2);
        CTX.fill();
        CTX.shadowColor = 'rgba(0, 255, 136, 0.8)';
        CTX.shadowBlur = 10;
        CTX.stroke();
    });

    particles.forEach((particle) => {
        CTX.fillStyle = particle.color;
        CTX.globalAlpha = particle.life / particle.maxLife;
        CTX.beginPath();
        CTX.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        CTX.fill();
    });
    CTX.globalAlpha = 1;

    pickups.forEach((pickup) => {
        const pulseSize = Math.sin(performance.now() * 0.01) * 2 + pickup.radius;
        const props = POWER_UP_PROPERTIES[pickup.type] || { color: '#00ff88' };

        CTX.fillStyle = props.color;
        CTX.globalAlpha = 0.7;
        CTX.beginPath();
        CTX.arc(pickup.x, pickup.y, pulseSize, 0, Math.PI * 2);
        CTX.fill();
        CTX.globalAlpha = 1;
        CTX.strokeStyle = props.color;
        CTX.lineWidth = 2;
        CTX.stroke();
    });

    const angle = Math.atan2(mouseY - player.y, mouseX - player.x);
    CTX.save();
    CTX.translate(player.x, player.y);
    CTX.rotate(angle);

    CTX.fillStyle = '#00ff88';
    CTX.beginPath();
    CTX.moveTo(player.radius, 0);
    CTX.lineTo(-player.radius, -player.radius);
    CTX.lineTo(-player.radius * 0.5, 0);
    CTX.lineTo(-player.radius, player.radius);
    CTX.closePath();
    CTX.fill();

    CTX.strokeStyle = '#00ccff';
    CTX.lineWidth = 2;
    CTX.stroke();

    if (player.activePowerUps[POWER_UP_TYPES.SHIELD] > 0) {
        CTX.strokeStyle = `rgba(0, 204, 255, ${0.5 + Math.sin(performance.now() * 0.02) * 0.3})`;
        CTX.lineWidth = 3;
        CTX.beginPath();
        CTX.arc(0, 0, player.radius + 10, 0, Math.PI * 2);
        CTX.stroke();
    }

    CTX.restore();
    CTX.shadowColor = 'transparent';
}

function gameLoop() {
    if (gameState === GAME_STATE.PLAYING) {
        update();
        draw();
        updateUI();
        updateFPS();
    }

    requestAnimationFrame(gameLoop);
}

function endGame() {
    gameState = GAME_STATE.GAME_OVER;
    if (score > bestScore) {
        bestScore = score;
        localStorage.setItem('stellarDefenderBest', bestScore);
    }

    GAME_OVER_SCREEN.style.display = 'flex';
    document.getElementById('finalWave').textContent = wave;
    document.getElementById('finalKills').textContent = killCount;
    document.getElementById('finalScoreValue').textContent = score;
}

function startGame() {
    gameState = GAME_STATE.PLAYING;
    START_SCREEN.style.display = 'none';
    score = 0;
    wave = 1;
    killCount = 0;
    level = 1;
    player.health = player.maxHealth;
    player.activePowerUps = {};
    player.powerUpInventory = {};
    projectiles.length = 0;
    enemies.length = 0;
    particles.length = 0;
    pickups.length = 0;
    lastFrameTime = performance.now();
    spawnWave();
}

function resetGame() {
    gameState = GAME_STATE.MENU;
    GAME_OVER_SCREEN.style.display = 'none';
    START_SCREEN.style.display = 'flex';
}

window.addEventListener('resize', resizeCanvas);
window.addEventListener('mousemove', (event) => {
    mouseX = event.clientX;
    mouseY = event.clientY;
});

window.addEventListener('touchmove', (event) => {
    event.preventDefault();
    mouseX = event.touches[0].clientX;
    mouseY = event.touches[0].clientY;
}, { passive: false });

CANVAS.addEventListener('click', () => {
    if (gameState === GAME_STATE.PLAYING) {
        playerShoot();
    }
});

CANVAS.addEventListener('touchstart', (event) => {
    event.preventDefault();
    if (gameState === GAME_STATE.PLAYING) {
        mouseX = event.touches[0].clientX;
        mouseY = event.touches[0].clientY;
        playerShoot();
    }
}, { passive: false });

document.addEventListener('keydown', (event) => {
    if (event.key === ' ' && gameState === GAME_STATE.PLAYING) {
        event.preventDefault();
        useStoredPowerUp();
    }
});

document.getElementById('playButton').addEventListener('click', startGame);
document.getElementById('restartButton').addEventListener('click', resetGame);

document.addEventListener('contextmenu', (event) => {
    if (gameState === GAME_STATE.PLAYING) {
        event.preventDefault();
    }
});

resizeCanvas();
gameLoop();
