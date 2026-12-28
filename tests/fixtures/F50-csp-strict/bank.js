// no innerHTML anywhere: the page asks for Trusted Types
const moves = [['Today', 'Quarry Lane Bakery', '-18.00', 'fresh'], ['Yesterday', 'Lower Town Library', '+364.00', 'in'], ['Monday', 'Ferry, one way', '-7.50', '']];
for (const [when, where, sum, kind] of moves) {
  const row = document.getElementById('moves').insertRow();
  if (kind === 'fresh') row.className = 'fresh';
  for (const text of [when, where, sum]) row.insertCell().textContent = text;
  if (kind === 'in') row.lastElementChild.className = 'in';
}
