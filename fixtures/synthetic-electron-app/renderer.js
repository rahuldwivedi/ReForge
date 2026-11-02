// Synthetic Electron renderer UI script
document.addEventListener('DOMContentLoaded', async () => {
  const statusEl = document.getElementById('status');
  const listEl = document.getElementById('notes-list');

  try {
    const res = await window.api.ping('hello from renderer');
    if (statusEl) {
      statusEl.textContent = res.status;
    }

    const notes = await window.api.listNotes();
    if (listEl && Array.isArray(notes)) {
      notes.forEach((n) => {
        const li = document.createElement('li');
        li.textContent = `${n.title}: ${n.content}`;
        listEl.appendChild(li);
      });
    }
  } catch (err) {
    console.error('IPC bridge error:', err);
  }
});
