const form = document.getElementById('icalForm');
const formCard = document.getElementById('formCard');
const successCard = document.getElementById('successCard');
const loadingOverlay = document.getElementById('loadingOverlay');
const submitBtn = document.getElementById('submitBtn');

form.addEventListener('submit', async (e) => {
  e.preventDefault();

  // Remove any previous error
  const oldErr = document.querySelector('.error-msg');
  if (oldErr) oldErr.remove();

  const icalUrl = document.getElementById('icalUrl').value.trim();
  const calName = document.getElementById('calName').value.trim();
  const calDescription = document.getElementById('calDescription').value.trim();
  const ignoreSummary = document.getElementById('ignoreSummary').value.trim();
  const ignoreDescription = document.getElementById('ignoreDescription').value.trim();
  const importEmptySummary = document.getElementById('importEmptySummary').value;
  const importEmptyDescription = document.getElementById('importEmptyDescription').value;
  const clientEmail = document.getElementById('clientEmail').value.trim();

  if (!icalUrl) return;

  // Show loading
  loadingOverlay.classList.remove('hidden');
  submitBtn.disabled = true;

  try {
    const response = await fetch('/.netlify/functions/deploy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        icalUrl,
        calName,
        calDescription,
        ignoreSummary,
        ignoreDescription,
        importEmptySummary,
        importEmptyDescription,
        clientEmail
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Deployment failed');
    }

    // Show success
    document.getElementById('resultUrl').value = data.filteredUrl;
    formCard.classList.add('hidden');
    successCard.classList.remove('hidden');
  } catch (err) {
    const errDiv = document.createElement('div');
    errDiv.className = 'error-msg';
    errDiv.textContent = err.message || 'Something went wrong. Please try again.';
    form.appendChild(errDiv);
  } finally {
    loadingOverlay.classList.add('hidden');
    submitBtn.disabled = false;
  }
});

function copyUrl() {
  const urlInput = document.getElementById('resultUrl');
  urlInput.select();
  navigator.clipboard.writeText(urlInput.value).then(() => {
    const hint = document.getElementById('copyHint');
    hint.style.display = 'block';
    setTimeout(() => { hint.style.display = 'none'; }, 2000);
  });
}

function resetForm() {
  form.reset();
  const oldErr = document.querySelector('.error-msg');
  if (oldErr) oldErr.remove();
}

function resetAll() {
  successCard.classList.add('hidden');
  formCard.classList.remove('hidden');
  form.reset();
}
