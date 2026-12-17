import { expect } from 'storybook/test';
import { assignment } from './assignment.js';

export default {
  title: 'Repair desk/Technician assignment',
  render: assignment,
  args: {
    ticket: { id: 'R-1042', model: 'Nikon Z6 II', fault: 'Shutter sticks', skill: 'Bodies', minutes: 90 },
    technicians: [
      { name: 'Maya Chen', skills: ['Bodies', 'Optics'], free: 240 },
      { name: 'Sam Patel', skills: ['Bodies', 'Lighting'], free: 90 },
      { name: 'Theo Kim', skills: ['Optics'], free: 120 },
      { name: 'Luis Vega', skills: ['Bodies'], free: 0 },
    ],
  },
};

// Signal completion only after the final assertion. The browser check fails on a missing play.
function play(test) {
  return async context => {
    const root = context.canvasElement;
    delete root.dataset.playResult;
    try {
      await test(context);
      root.dataset.playResult = 'passed';
    } catch (error) {
      root.dataset.playResult = 'failed';
      throw error;
    }
  };
}

const maya = canvas => canvas.getByRole('radio', { name: /Maya Chen/ });
const action = canvas => canvas.getByRole('button', { name: 'Assign repair' });

async function review({ canvas, userEvent }) {
  await userEvent.click(maya(canvas));
  await userEvent.click(action(canvas));
  await expect(canvas.getByRole('dialog', { name: 'Assign to Maya Chen?' }))
    .toHaveTextContent(/R-1042.*1h 30m.*2h 30m/);
}

async function confirm(context) {
  await review(context);
  await context.userEvent.click(context.canvas.getByRole('button', { name: 'Confirm assignment' }));
}

export const Ready = {
  play: play(async ({ canvas }) => {
    await expect(action(canvas)).toBeDisabled();
    await expect(maya(canvas)).toBeEnabled();
    await expect(canvas.getByRole('radio', { name: /Theo Kim.*Requires Bodies/ })).toBeDisabled();
    await expect(canvas.getByRole('radio', { name: /Luis Vega.*Fully booked/ })).toBeDisabled();
  }),
};

export const Blocked = {
  args: { ticket: { id: 'R-1046', model: 'Profoto B10X', fault: 'Flash cuts out', skill: 'Lighting', minutes: 150 } },
  play: play(async ({ canvas }) => {
    await expect(canvas.getByText(/No matching capacity/)).toBeVisible();
    await expect(canvas.getByRole('radio', { name: /Sam Patel.*Only 1h 30m free/ })).toBeDisabled();
    for (const option of canvas.getAllByRole('radio')) await expect(option).toBeDisabled();
    await expect(action(canvas)).toBeDisabled();
  }),
};

export const Empty = {
  args: { technicians: [] },
  play: play(async ({ canvas }) => {
    await expect(canvas.getByText(/No technicians on this shift/)).toBeVisible();
    await expect(canvas.queryByRole('radio')).toBeNull();
    await expect(action(canvas)).toBeDisabled();
  }),
};

export const Cancel = {
  play: play(async context => {
    const { canvas, userEvent } = context;
    await review(context);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await expect(canvas.queryByRole('dialog')).toBeNull();
    await expect(maya(canvas)).toBeChecked();
    await expect(maya(canvas)).toHaveAccessibleName(/4h free/);
    await expect(action(canvas)).toHaveFocus();
  }),
};

export const Error = {
  args: { failOnce: true },
  play: play(async context => {
    const { canvas } = context;
    await confirm(context);
    await expect(canvas.getByRole('alert')).toHaveTextContent('No time was reserved');
    await expect(maya(canvas)).toBeChecked();
    await expect(action(canvas)).toHaveFocus();
  }),
};

export const Success = {
  play: play(async context => {
    const { canvas } = context;
    await confirm(context);
    await expect(canvas.getByRole('status')).toHaveTextContent('Assigned to Maya Chen');
    await expect(canvas.getByText('1h 30m reserved. 2h 30m left this shift.')).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Undo assignment' })).toHaveFocus();
  }),
};

export const Undo = {
  play: play(async context => {
    const { canvas, userEvent } = context;
    await confirm(context);
    await userEvent.click(canvas.getByRole('button', { name: 'Undo assignment' }));
    await expect(canvas.getByText('Unassigned')).toBeVisible();
    await expect(maya(canvas)).toHaveFocus();
    await expect(maya(canvas)).toHaveAccessibleName(/4h free/);
    await expect(canvas.queryByRole('button', { name: 'Undo assignment' })).toBeNull();
  }),
};
