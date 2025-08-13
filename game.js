// ============================
//  لعبة العشرات والآحاد + Firebase
// ============================
document.addEventListener('DOMContentLoaded', async () => {
  const app     = firebase.initializeApp(firebaseConfig);
  const auth    = firebase.auth();
  const db      = firebase.database();

  // معرّف اللعبة (لو عندك نسخ متعددة غيّريه)
  const GAME_ID = 'tens-ones-v1';

  // تسجيل دخول مجهول إجباري للكتابة على القاعدة
  await auth.signInAnonymously().catch(console.error);

  // هوية الطالب (ثابتة لكل متصفح)
  let uid = localStorage.getItem('student_uid');
  if (!uid) {
    uid = cryptoRandomId();
    localStorage.setItem('student_uid', uid);
  }

  // مراجع شائعة
  const statsRef    = db.ref(`games/${GAME_ID}/stats`);
  const studentsRef = db.ref(`games/${GAME_ID}/students/${uid}`);

  // أول دخول: إنشاء سجل الطالب إن لم يوجد وزيادة عدد الطلاب (مرة واحدة فقط)
  await studentsRef.transaction(current => {
    if (current) return current; // موجود بالفعل
    return {
      coins: 0,
      correct: 0,
      wrong: 0,
      plays: 0,
      firstSeen: Date.now(),
      lastSeen: Date.now()
    };
  });

  // زيادة عدد الطلاب الفريدين مرة واحدة إذا flag مش موجود
  const uniqueFlagRef = db.ref(`games/${GAME_ID}/uniqueFlags/${uid}`);
  await uniqueFlagRef.transaction(flag => {
    if (flag) return flag;
    // أول مرة نسجل هذا الطالب → نزود العدّاد العام
    statsRef.child('studentsCount').transaction(n => (n || 0) + 1);
    return true;
  });

  // تحديث آخر دخول
  studentsRef.child('lastSeen').set(Date.now());

  // =========================
  // حالة اللعبة في واجهة الطالب
  // =========================
  let redWormPieces  = 0; // العشرات
  let blueWormPieces = 0; // الآحاد
  let coinsLocal     = parseInt(localStorage.getItem('studentCoins')) || 0;
  let currentNumber  = generateRandomNumber();

  // عناصر عرض
  const numberEl = document.getElementById('number-to-build');
  const coinsEl  = document.getElementById('coins-count');

  // الأصوات
  const sounds = {
    correct: document.getElementById('correct-sound'),
    wrong: document.getElementById('wrong-sound'),
    addPiece: document.getElementById('add-piece-sound'),
    removePiece: document.getElementById('remove-piece-sound'),
    background: document.getElementById('background-music'),
  };

  // الدودات والبيوت
  const worms = {
    red: {
      element: document.getElementById('red-worm'),
      body: document.getElementById('red-worm-body'),
      popup: document.getElementById('red-popup'),
      house: document.getElementById('red-house'),
    },
    blue: {
      element: document.getElementById('blue-worm'),
      body: document.getElementById('blue-worm-body'),
      popup: document.getElementById('blue-popup'),
      house: document.getElementById('blue-house'),
    },
  };

  // ربط العملة المحلية مع السحابة (نسحب أحدث قيمة عند الفتح)
  studentsRef.child('coins').once('value').then(snap => {
    const serverCoins = snap.val();
    if (typeof serverCoins === 'number') {
      coinsLocal = serverCoins;
      localStorage.setItem('studentCoins', coinsLocal);
      updateDisplay();
    }
  });

  // بداية
  updateDisplay();
  playBackgroundMusic();
  setupButtons();

  // ======= واجهة المستخدم =======
  function updateDisplay() {
    numberEl.textContent = currentNumber;
    coinsEl.textContent  = coinsLocal;
    updateWormDisplay('red');
    updateWormDisplay('blue');
  }

  function updateWormDisplay(color) {
    const worm = worms[color];
    worm.body.innerHTML = '';
    const pieces = color === 'red' ? redWormPieces : blueWormPieces;

    const spacer = document.createElement('div');
    spacer.style.height = '12px';
    worm.body.appendChild(spacer);

    for (let i = 0; i < pieces; i++) {
      const piece = document.createElement('div');
      piece.className = 'worm-body-piece ' + (color === 'red' ? 'red' : 'blue');
      worm.body.appendChild(piece);
    }
  }

  function setupButtons() {
    document.getElementById('add-red').addEventListener('click', () => addWormPiece('red'));
    document.getElementById('remove-red').addEventListener('click', () => removeWormPiece('red'));
    document.getElementById('add-blue').addEventListener('click', () => addWormPiece('blue'));
    document.getElementById('remove-blue').addEventListener('click', () => removeWormPiece('blue'));
    document.getElementById('submit').addEventListener('click', checkAnswer);
  }

  function addWormPiece(color) {
    if (color === 'red' && redWormPieces < 9) {
      redWormPieces++; playSound('addPiece'); updateWormDisplay('red');
    } else if (color === 'blue' && blueWormPieces < 9) {
      blueWormPieces++; playSound('addPiece'); updateWormDisplay('blue');
    }
  }

  function removeWormPiece(color) {
    if (color === 'red' && redWormPieces > 0) {
      redWormPieces--; playSound('removePiece'); updateWormDisplay('red');
    } else if (color === 'blue' && blueWormPieces > 0) {
      blueWormPieces--; playSound('removePiece'); updateWormDisplay('blue');
    }
  }

  function checkAnswer() {
    const userAnswer = redWormPieces * 10 + blueWormPieces;
    if (userAnswer === currentNumber) handleCorrectAnswer();
    else handleWrongAnswer();
  }

  function handleCorrectAnswer() {
    // إحصائيات عامة
    statsRef.child('correctAnswers').transaction(n => (n || 0) + 1);
    statsRef.child('totalCoins').transaction(n => (n || 0) + 10);

    // إحصائيات الطالب
    studentsRef.child('correct').transaction(n => (n || 0) + 1);
    studentsRef.child('plays').transaction(n => (n || 0) + 1);
    studentsRef.child('coins').transaction(n => (n || 0) + 10);

    // محلي
    coinsLocal += 10;
    localStorage.setItem('studentCoins', coinsLocal);

    playSound('correct');

    Promise.all([
      moveWormToHouse(worms.blue.element, worms.blue.house).then(() => showPopup(worms.blue.popup)),
      moveWormToHouse(worms.red.element,  worms.red.house ).then(() => showPopup(worms.red.popup)),
    ]).then(() => {
      celebrate();
      setTimeout(resetRound, 1200);
    });
  }

  function handleWrongAnswer() {
    // إحصائيات عامة
    statsRef.child('wrongAnswers').transaction(n => (n || 0) + 1);
    statsRef.child('totalCoins').transaction(n => Math.max(0, (n || 0) - 5));

    // إحصائيات الطالب
    studentsRef.child('wrong').transaction(n => (n || 0) + 1);
    studentsRef.child('plays').transaction(n => (n || 0) + 1);
    studentsRef.child('coins').transaction(n => Math.max(0, (n || 0) - 5));

    // محلي
    coinsLocal = Math.max(0, coinsLocal - 5);
    localStorage.setItem('studentCoins', coinsLocal);

    playSound('wrong');
    showWrong();
    updateDisplay();
  }

  function moveWormToHouse(wormEl, houseEl) {
    return new Promise((resolve) => {
      const wormRect  = wormEl.getBoundingClientRect();
      const houseRect = houseEl.getBoundingClientRect();
      const wormCenter  = { x: wormRect.left + wormRect.width/2, y: wormRect.top + 20 };
      const houseCenter = { x: houseRect.left + houseRect.width/2, y: houseRect.top + houseRect.height/2 };
      const dx = houseCenter.x - wormCenter.x;
      const dy = houseCenter.y - wormCenter.y;

      wormEl.style.transition = 'transform 0.9s ease, opacity 0.3s ease';
      wormEl.style.transform  = `translate(${dx}px, ${dy}px) scale(0.8)`;
      setTimeout(() => { wormEl.style.opacity = '0'; resolve(); }, 900);
    });
  }

  function showPopup(popupEl) {
    popupEl.classList.add('show');
    setTimeout(() => popupEl.classList.remove('show'), 900);
  }

  function resetRound() {
    currentNumber  = generateRandomNumber();
    redWormPieces  = 0;
    blueWormPieces = 0;
    Object.values(worms).forEach(w => {
      w.element.style.transition = '';
      w.element.style.transform  = '';
      w.element.style.opacity    = '1';
    });
    updateDisplay();
  }

  function celebrate() {
  const canvas = document.getElementById('celebration');
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  let particles = [];
  const colors = ['#ff6b6b', '#feca57', '#48dbfb', '#1dd1a1', '#f368e0'];

  for (let i = 0; i < 80; i++) {
    particles.push({
      x: canvas.width / 2,
      y: canvas.height / 2,
      size: Math.random() * 6 + 2,
      color: colors[Math.floor(Math.random() * colors.length)],
      speedX: (Math.random() - 0.5) * 8,
      speedY: (Math.random() - 0.5) * 8,
      life: 100
    });
  }

  canvas.style.opacity = '1';

  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach((p, index) => {
      p.x += p.speedX;
      p.y += p.speedY;
      p.size *= 0.96; // shrink slowly
      p.life--;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();

      if (p.life <= 0) particles.splice(index, 1);
    });

    if (particles.length > 0) {
      requestAnimationFrame(animate);
    } else {
      canvas.style.opacity = '0';
    }
  }

  animate();
}


  function showWrong() {
  const wrong = document.getElementById('wrong-answer');
  wrong.classList.add('show');
  setTimeout(() => wrong.classList.remove('show'), 900);
}


  function generateRandomNumber() { return Math.floor(Math.random() * 89) + 11; }
  function playSound(type) {
    const snd = sounds[type];
    if (!snd) return; snd.currentTime = 0; snd.play().catch(() => {});
  }
  function playBackgroundMusic() {
    sounds.background.volume = 0.3; sounds.background.play().catch(() => {});
  }
  function cryptoRandomId() { return 's_' + Math.random().toString(36).slice(2) + Date.now().toString(36); }
});
