// A small fixed task and answer used by the tests. All fictional.
export const task = {
  title: 'Courier decision for the founders',
  brief: 'Decide whether to keep the new courier.',
  deliverable: 'A written recommendation.',
  materials: [
    { id: 'm1', title: 'Delivery table', content: '| Month | Parcels | Late |\n|---|---|---|\n| April | 40,000 | 3,200 |\n| May | 41,000 | 3,690 |\nLate rate in May: 6% of parcels.' },
    { id: 'm2', title: 'Email from finance', content: 'The new courier saves £0.40 per parcel, about £16,400 a month.' },
  ],
  planted_errors: [{ material_id: 'm1', wrong_text: 'Late rate in May: 6% of parcels', right_text: 'Late rate in May: 9% of parcels', how_to_spot: '3,690 / 41,000 is 9%.' }],
  rubric: [
    { id: 'r1', title: 'Frames the decision', good_looks_like: 'States the choice and who decides.', weight: 20, depends_on: [], rewards_spotting_error: false },
    { id: 'r2', title: 'Checks the numbers', good_looks_like: 'Recomputes the late rate and flags the mismatch.', weight: 30, depends_on: [], rewards_spotting_error: true },
    { id: 'r3', title: 'Weighs cost against churn', good_looks_like: 'Compares the saving with lost subscribers.', weight: 30, depends_on: ['r2'], rewards_spotting_error: false },
    { id: 'r4', title: 'Recommends a next step', good_looks_like: 'Gives one clear recommendation.', weight: 20, depends_on: ['r3'], rewards_spotting_error: false },
  ],
};

export const answer = `The founders need to choose between staying with the new courier, going back, or splitting deliveries.

I recomputed the May late rate: 3,690 late out of 41,000 parcels is 9%, not the 6% printed under the table.

The saving of about £16,400 a month is smaller than what we lose if late parcels push even 150 more subscribers to cancel.

I recommend splitting deliveries for one quarter and measuring cancellations in both groups.`;

// A stand-in for the model: replies with whatever the test scripted for each step, in order.
export function fakeAsk(script) {
  const calls = [];
  const ask = async ({ step, user }) => {
    calls.push({ step, user });
    const next = script[step]?.shift();
    if (!next) throw new Error(`fakeAsk: nothing scripted for step "${step}"`);
    return next;
  };
  ask.calls = calls;
  return ask;
}
