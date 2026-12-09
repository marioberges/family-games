const form = document.getElementById('join');
const input = document.getElementById('code');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const c = input.value.toUpperCase().replace(/[^A-Z]/g, '');
  if (c.length === 4) location.href = `/j/${c}`;
});
