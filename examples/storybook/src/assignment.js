import './assignment.css';

function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && hours + 'h', rest && rest + 'm'].filter(Boolean).join(' ') || '0m';
}

function reason(ticket, person) {
  if (!person.skills.includes(ticket.skill)) return 'Requires ' + ticket.skill;
  if (!person.free) return 'Fully booked';
  if (person.free < ticket.minutes) return 'Only ' + duration(person.free) + ' free';
  return '';
}

// Each render owns its draft and fake reservation. Story args stay immutable.
export function assignment({ ticket, technicians, failOnce = false }) {
  const card = document.createElement('article');
  card.className = 'repair';
  card.innerHTML = `
    <header>
      <div><code></code><span class="state">Unassigned</span></div>
      <h1></h1>
      <p class="job"></p>
    </header>
    <section>
      <fieldset>
        <legend>Choose a technician</legend>
        <p class="hint"></p>
      </fieldset>
      <p role="alert" hidden></p>
      <footer>
        <p class="estimate" aria-live="polite"></p>
        <button type="button" disabled>Assign repair</button>
      </footer>
    </section>
    <aside hidden>
      <div role="status"><h2></h2></div>
      <p></p>
      <button type="button">Undo assignment</button>
    </aside>
    <dialog aria-labelledby="review-title" aria-describedby="review-detail">
      <h2 id="review-title"></h2>
      <p id="review-detail"></p>
      <div>
        <button type="button" class="secondary" autofocus>Cancel</button>
        <button type="button" class="confirm">Confirm assignment</button>
      </div>
    </dialog>`;

  const get = selector => card.querySelector(selector);
  const choices = get('fieldset');
  const review = get('dialog');
  const assign = get('footer button');
  const undo = get('aside button');
  const error = get('[role=alert]');
  const eligible = technicians.filter(person => !reason(ticket, person));
  let selected;
  let shouldFail = failOnce;

  get('code').textContent = ticket.id;
  get('h1').textContent = ticket.model;
  get('.job').textContent = [ticket.fault, ticket.skill, duration(ticket.minutes) + ' estimate'].join(' · ');
  get('.hint').textContent = !technicians.length
    ? 'No technicians on this shift. Leave this repair in the queue.'
    : eligible.length === 0
      ? 'No matching capacity. Check again when the schedule changes.'
      : eligible.length + ' of ' + technicians.length + ' can take this repair today.';

  const remaining = () => duration(selected.free - ticket.minutes);
  for (const person of technicians) {
    const unavailable = reason(ticket, person);
    const row = document.createElement('label');
    row.innerHTML = '<input type="radio" name="technician"><span><strong></strong><small></small></span><b></b>';
    const radio = row.querySelector('input');
    radio.disabled = Boolean(unavailable);
    row.querySelector('strong').textContent = person.name;
    row.querySelector('small').textContent = person.skills.join(' · ');
    row.querySelector('b').textContent = unavailable || duration(person.free) + ' free';
    radio.onchange = () => {
      selected = person;
      error.hidden = true;
      assign.disabled = false;
      get('.estimate').textContent = person.name + ' will have ' + remaining() + ' left.';
    };
    choices.append(row);
  }

  assign.onclick = () => {
    if (!selected || reason(ticket, selected)) return;
    get('#review-title').textContent = 'Assign to ' + selected.name + '?';
    get('#review-detail').textContent =
      ticket.id + ' · ' + ticket.model + ' reserves ' + duration(ticket.minutes) +
      ' and leaves ' + remaining() + ' free this shift.';
    review.showModal();
  };
  get('.secondary').onclick = () => review.close();
  get('.confirm').onclick = () => {
    review.close();
    if (shouldFail) {
      shouldFail = false;
      error.hidden = false;
      error.textContent = 'Could not save. No time was reserved. Your selection is here. Choose Assign repair to retry.';
      assign.focus();
      return;
    }
    error.hidden = true;
    get('section').hidden = true;
    get('aside').hidden = false;
    get('.state').textContent = 'Assigned';
    get('[role=status] h2').textContent = 'Assigned to ' + selected.name;
    get('aside p').textContent = duration(ticket.minutes) + ' reserved. ' + remaining() + ' left this shift.';
    undo.focus();
  };
  undo.onclick = () => {
    get('aside').hidden = true;
    get('section').hidden = false;
    get('.state').textContent = 'Unassigned';
    get('input:checked').focus();
  };
  return card;
}
