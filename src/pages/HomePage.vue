<script setup lang="ts">
import AppShell from '../components/AppShell.vue'
</script>

<template>
  <AppShell
    brand="CTTTC"
    title="Control To Tone To Control"
    lede="Prototype link for driving RC cars and UGVs over telephone-band audio — speaker, phone line, or radio path. TX encodes stick commands as FSK; RX decodes them into motion."
    role="hub"
  >
    <div class="cards">
      <RouterLink class="card tx" to="/tx">
        <span class="tag">Transmitter</span>
        <strong>Controller Stream</strong>
        <span class="desc">Stick + horn → telephone-band FSK out the speaker (or WS line sim).</span>
        <span class="go">Open →</span>
      </RouterLink>

      <RouterLink class="card rx" to="/rx">
        <span class="tag">Receiver</span>
        <strong>RC / UGV Decode</strong>
        <span class="desc">Mic or WS listens for FSK, recovers frames, drives the virtual vehicle.</span>
        <span class="go">Open →</span>
      </RouterLink>
    </div>

    <p class="howto">
      Tip: run TX on device/tab&nbsp;A and RX on B. Aim A’s speaker at B’s mic — or use WebSocket to simulate a wired phone circuit.
    </p>
  </AppShell>
</template>

<style scoped>
.cards {
  display: grid;
  gap: 1rem;
}

@media (min-width: 720px) {
  .cards {
    grid-template-columns: 1fr 1fr;
  }
}

.card {
  display: grid;
  gap: 0.55rem;
  padding: 1.4rem 1.35rem 1.2rem;
  text-decoration: none;
  color: inherit;
  border: 1px solid rgba(0, 220, 190, 0.2);
  background:
    radial-gradient(circle at 20% 0%, rgba(0, 220, 190, 0.1), transparent 55%),
    rgba(0, 0, 0, 0.28);
  transition: transform 160ms ease, border-color 160ms ease, background 160ms ease;
}

.card:hover {
  transform: translateY(-3px);
  border-color: rgba(0, 220, 190, 0.55);
}

.card.tx {
  border-color: rgba(255, 140, 60, 0.28);
  background:
    radial-gradient(circle at 20% 0%, rgba(255, 140, 60, 0.14), transparent 55%),
    rgba(0, 0, 0, 0.28);
}

.card.tx:hover {
  border-color: rgba(255, 140, 60, 0.65);
}

.card.rx {
  border-color: rgba(80, 180, 255, 0.28);
  background:
    radial-gradient(circle at 20% 0%, rgba(80, 180, 255, 0.14), transparent 55%),
    rgba(0, 0, 0, 0.28);
}

.card.rx:hover {
  border-color: rgba(80, 180, 255, 0.65);
}

.tag {
  font-size: 0.72rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--muted);
}

.card strong {
  font-family: "Bebas Neue", sans-serif;
  font-size: 2rem;
  letter-spacing: 0.04em;
  font-weight: 400;
  color: #e8fff8;
}

.desc {
  color: rgba(220, 240, 236, 0.75);
  line-height: 1.4;
  font-size: 0.95rem;
}

.go {
  margin-top: 0.4rem;
  color: var(--accent);
  font-size: 0.9rem;
}

.card.tx .go { color: #ffb070; }
.card.rx .go { color: #7ec4ff; }

.howto {
  margin: 1.5rem 0 0;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1.45;
  max-width: 40rem;
}
</style>
