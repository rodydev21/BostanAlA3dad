// ============================
//  لوحة تحكم المعلم + Firebase
// ============================
document.addEventListener('DOMContentLoaded', async () => {
  const app  = firebase.initializeApp(firebaseConfig);
  const auth = firebase.auth();
  const db   = firebase.database();

  const GAME_ID = 'tens-ones-v1';

  // لازم تسجيل دخول مجهول للوصول للقاعدة حسب القواعد
  await auth.signInAnonymously().catch(console.error);

  const statsRef     = db.ref(`games/${GAME_ID}/stats`);
  const studentsRoot = db.ref(`games/${GAME_ID}/students`);

  // إعداد رابط اللعبة للطلاب
  setupGameLink();

  // الاستماع الفوري للإحصائيات
  statsRef.on('value', snap => {
    const s = snap.val() || {};
    document.getElementById('students-count').textContent = s.studentsCount || 0;
    document.getElementById('correct-answers').textContent = s.correctAnswers || 0;
    document.getElementById('wrong-answers').textContent   = s.wrongAnswers || 0;
    document.getElementById('total-coins').textContent     = s.totalCoins || 0;
  });

  // تحميل وتحديث جدول الطلاب في الوقت الفعلي
  studentsRoot.on('value', snap => {
    const data = snap.val() || {};
    const rowsEl = document.getElementById('students-rows');
    rowsEl.innerHTML = '';
    const entries = Object.entries(data);
    entries.sort((a,b) => (b[1]?.lastSeen || 0) - (a[1]?.lastSeen || 0));
    entries.forEach(([id, st], idx) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${idx+1}</td>
        <td>${id.slice(0,10)}...</td>
        <td>${st.coins || 0}</td>
        <td>${st.correct || 0}</td>
        <td>${st.wrong || 0}</td>
        <td>${st.plays || 0}</td>
        <td>${st.lastSeen ? new Date(st.lastSeen).toLocaleString('ar-EG') : '-'}</td>
      `;
      rowsEl.appendChild(tr);
    });
  });

  // زر تصفير شامل
  document.getElementById('reset-counter').addEventListener('click', async () => {
    if (!confirm('هل أنت متأكد من تصفير جميع الإحصائيات؟ هذا الإجراء لا يمكن التراجع عنه.')) return;
    try {
      // تصفير الإحصائيات العامة
      await statsRef.set({
        studentsCount: 0,
        correctAnswers: 0,
        wrongAnswers: 0,
        totalCoins: 0
      });
      // حذف الطلاب والفلاغات
      await Promise.all([
        db.ref(`games/${GAME_ID}/students`).remove(),
        db.ref(`games/${GAME_ID}/uniqueFlags`).remove()
      ]);
      alert('تم تصفير جميع الإحصائيات بنجاح.');
    } catch (e) {
      console.error(e);
      alert('حدث خطأ أثناء التصفير.');
    }
  });

  function setupGameLink() {
    const gameLink = window.location.href.replace('admin.html', 'game.html');
    const linkInput = document.getElementById('game-link');
    linkInput.value = gameLink;
    document.getElementById('copy-link').addEventListener('click', function() {
      linkInput.select();
      document.execCommand('copy');
      alert('تم نسخ رابط اللعبة!');
    });
  }
});
