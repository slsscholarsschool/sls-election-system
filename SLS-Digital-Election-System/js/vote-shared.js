// Shared logic for a single-race polling station page.
// Each page sets window.RACE_SCOPE before loading this script:
//   RACE_SCOPE = null            -> the whole-school race (no group)
//   RACE_SCOPE = 'Sathya Group'  -> that group's contested race, etc.

SLS.renderHeader('vote');
SLS.renderFooter();

const loadingStep = document.getElementById('loading-step');
const closedStep = document.getElementById('closed-step');
const ballotStep = document.getElementById('ballot-step');
const doneStep = document.getElementById('done-step');
const candidateList = document.getElementById('candidate-list');
const ballotAlert = document.getElementById('ballot-alert');
const submitBtn = document.getElementById('submit-ballot');

let resetTimer = null;
let currentPosition = null;
const AUTO_RESET_SECONDS = 6;

function hideAll() {
  loadingStep.style.display = 'none';
  closedStep.style.display = 'none';
  ballotStep.style.display = 'none';
  doneStep.style.display = 'none';
}

function showClosed(heading, message) {
  hideAll();
  closedStep.style.display = 'block';
  document.getElementById('closed-heading').textContent = heading;
  document.getElementById('closed-message').textContent = message;
}

async function boot() {
  hideAll();
  loadingStep.style.display = 'block';
  clearTimeout(resetTimer);

  try {
    const election = await SLS.api('/api/election');

    if (election.status !== 'open') {
      showClosed(
        election.status === 'closed' ? 'Voting Has Closed' : 'Voting Has Not Started Yet',
        election.status === 'closed'
          ? 'Thank you to everyone who voted. Results will be announced by the election committee.'
          : 'Please check back once the election committee opens voting.'
      );
      return;
    }

    const data = await SLS.api('/api/candidates');
    const scope = window.RACE_SCOPE || null;
    currentPosition = (data.contested || []).find(p => (p.group_name || null) === scope) || null;

    if (!currentPosition) {
      showClosed('This Race Is Not Open', 'This post was decided unopposed, or is not part of this year\'s ballot — check the Results page.');
      return;
    }

    document.getElementById('race-title').textContent =
      (currentPosition.group_name ? currentPosition.group_name + ' — ' : '') + currentPosition.title;
    renderBallot(currentPosition);
    hideAll();
    ballotStep.style.display = 'block';
  } catch (err) {
    hideAll();
    loadingStep.style.display = 'block';
    loadingStep.innerHTML = `<div class="alert alert-error">${SLS.escapeHtml(err.message)}</div>`;
  }
}

function renderBallot(pos) {
  ballotAlert.innerHTML = '';
  submitBtn.disabled = true;
  submitBtn.textContent = 'Submit Vote';

  candidateList.innerHTML = pos.candidates.map((c, i) => `
    <li>
      <label class="ballot-option" data-candidate-id="${c.id}">
        <span class="ballot-num mono">${String(i + 1).padStart(2, '0')}</span>
        <input type="radio" name="candidate" value="${c.id}" required>
        <span class="ballot-radio"></span>
        ${c.photo ? `<img class="ballot-photo" src="${SLS.escapeHtml(c.photo)}" alt="">` : `<span class="ballot-photo" aria-hidden="true"></span>`}
        <span>
          <div class="ballot-candidate-name">${SLS.escapeHtml(c.name)}</div>
          ${c.class_name ? `<div class="ballot-candidate-class">${SLS.escapeHtml(c.class_name)}</div>` : ''}
        </span>
      </label>
    </li>
  `).join('');

  candidateList.querySelectorAll('.ballot-option').forEach(opt => {
    opt.addEventListener('click', () => {
      candidateList.querySelectorAll('.ballot-option').forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
      submitBtn.disabled = false;
    });
  });
}

// Buzzer sound — synthesized in-browser (Web Audio API), no audio file or
// network needed, so it works even on a fully offline polling device.
function playBuzzer() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    [0, 0.18].forEach(offset => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(220, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.35, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.18);
    });
  } catch (e) { /* audio not available — silently skip */ }
}

document.getElementById('ballot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  ballotAlert.innerHTML = '';

  const checked = candidateList.querySelector('input[type="radio"]:checked');
  if (!checked) {
    ballotAlert.innerHTML = `<div class="alert alert-error">Please select a candidate first.</div>`;
    return;
  }

  submitBtn.disabled = true;
  submitBtn.textContent = 'Submitting...';

  try {
    await SLS.api('/api/vote', {
      method: 'POST',
      body: { votes: [{ positionId: currentPosition.id, candidateId: Number(checked.value) }] }
    });
    playBuzzer();
    hideAll();
    doneStep.style.display = 'block';
    startAutoReset();
  } catch (err) {
    ballotAlert.innerHTML = `<div class="alert alert-error">${SLS.escapeHtml(err.message)}</div>`;
    submitBtn.disabled = false;
    submitBtn.textContent = 'Submit Vote';
  }
});

function startAutoReset() {
  let remaining = AUTO_RESET_SECONDS;
  const msg = document.getElementById('countdown-msg');
  const tick = () => {
    msg.textContent = `Loading the next ballot in ${remaining}s...`;
    if (remaining <= 0) { boot(); return; }
    remaining -= 1;
    resetTimer = setTimeout(tick, 1000);
  };
  tick();
}

document.getElementById('next-voter-btn').addEventListener('click', () => {
  clearTimeout(resetTimer);
  boot();
});

boot();
