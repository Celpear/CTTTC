<script setup lang="ts">
defineProps<{
  brand: string
  title: string
  lede: string
  role: 'hub' | 'tx' | 'rx'
}>()
</script>

<template>
  <div class="shell" :data-role="role">
    <header class="hero">
      <div class="hero-bg" aria-hidden="true" />
      <div class="hero-inner">
        <RouterLink v-if="role !== 'hub'" to="/" class="back">← Home</RouterLink>
        <p class="brand">{{ brand }}</p>
        <h1>{{ title }}</h1>
        <p class="lede">{{ lede }}</p>
        <slot name="cta" />
      </div>
    </header>
    <main class="main">
      <slot />
    </main>
    <footer>
      <p>
        Short CRC-protected RC frames over telephone-band FSK — toward RC cars / UGVs on phone lines.
      </p>
      <p class="credit">
        Powered by
        <a href="https://www.tealmesh.app" target="_blank" rel="noopener noreferrer">www.tealmesh.app</a>
        — stay connected.
      </p>
    </footer>
  </div>
</template>

<style scoped>
.shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.hero {
  position: relative;
  min-height: min(58vh, 520px);
  display: grid;
  place-items: end stretch;
  overflow: hidden;
}

.shell[data-role='rx'] .hero {
  min-height: min(42vh, 380px);
}

.shell[data-role='tx'] .hero {
  min-height: min(36vh, 320px);
}

@media (max-width: 640px) {
  .shell[data-role='tx'] .hero,
  .shell[data-role='rx'] .hero {
    min-height: auto;
  }

  .shell[data-role='tx'] .hero-inner,
  .shell[data-role='rx'] .hero-inner {
    padding: 1rem 1rem 1.25rem;
  }

  .shell[data-role='tx'] .brand,
  .shell[data-role='rx'] .brand {
    font-size: clamp(2.6rem, 16vw, 3.6rem);
  }

  .shell[data-role='tx'] .lede,
  .shell[data-role='rx'] .lede {
    font-size: 0.9rem;
    margin-top: 0.45rem;
  }

  .shell[data-role='tx'] .main,
  .shell[data-role='rx'] .main {
    padding: 0.85rem 0.85rem 1.25rem;
  }

  .shell[data-role='tx'] footer,
  .shell[data-role='rx'] footer {
    padding: 0.85rem;
    font-size: 0.75rem;
  }
}

.hero-bg {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(120deg, rgba(6, 16, 20, 0.55), rgba(6, 16, 20, 0.82)),
    radial-gradient(ellipse 90% 70% at 70% 40%, rgba(0, 220, 190, 0.22), transparent 55%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cpath d='M0 80h160M80 0v160' stroke='%2300dcbd' stroke-opacity='.06' stroke-width='1'/%3E%3C/svg%3E"),
    linear-gradient(165deg, #0a161c 0%, #123028 48%, #0c1a22 100%);
  background-size: cover, cover, 80px 80px, cover;
  animation: drift 18s ease-in-out infinite alternate;
}

.shell[data-role='tx'] .hero-bg {
  background:
    linear-gradient(120deg, rgba(20, 10, 6, 0.55), rgba(10, 14, 18, 0.85)),
    radial-gradient(ellipse 90% 70% at 30% 50%, rgba(255, 140, 60, 0.2), transparent 55%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cpath d='M0 80h160M80 0v160' stroke='%23ff8c3c' stroke-opacity='.06' stroke-width='1'/%3E%3C/svg%3E"),
    linear-gradient(165deg, #1a100c 0%, #281810 48%, #0c141a 100%);
}

.shell[data-role='rx'] .hero-bg {
  background:
    linear-gradient(120deg, rgba(6, 16, 20, 0.6), rgba(6, 16, 20, 0.88)),
    radial-gradient(ellipse 90% 70% at 80% 35%, rgba(80, 180, 255, 0.18), transparent 55%),
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cpath d='M0 80h160M80 0v160' stroke='%2350b4ff' stroke-opacity='.06' stroke-width='1'/%3E%3C/svg%3E"),
    linear-gradient(165deg, #0a121c 0%, #102030 48%, #0c1a22 100%);
}

@keyframes drift {
  from { background-position: center, 60% 40%, 0 0, center; }
  to { background-position: center, 45% 55%, 40px 20px, center; }
}

.hero-inner {
  position: relative;
  z-index: 1;
  padding: clamp(1.75rem, 5vw, 3.5rem);
  max-width: 920px;
}

.back {
  display: inline-block;
  margin-bottom: 0.75rem;
  color: rgba(220, 240, 236, 0.7);
  text-decoration: none;
  font-size: 0.9rem;
}

.back:hover {
  color: #fff;
}

.brand {
  margin: 0 0 0.35rem;
  font-family: "Bebas Neue", sans-serif;
  font-size: clamp(3.8rem, 12vw, 7.5rem);
  line-height: 0.9;
  letter-spacing: 0.04em;
  color: #e8fff8;
  text-shadow: 0 0 40px rgba(0, 220, 190, 0.35);
  animation: brand-in 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.shell[data-role='tx'] .brand {
  text-shadow: 0 0 40px rgba(255, 140, 60, 0.35);
}

.shell[data-role='rx'] .brand {
  text-shadow: 0 0 40px rgba(80, 180, 255, 0.35);
}

h1 {
  margin: 0;
  font-family: "IBM Plex Sans", sans-serif;
  font-weight: 500;
  font-size: clamp(1.1rem, 2.2vw, 1.45rem);
  color: #9fd9cf;
  letter-spacing: 0.02em;
  animation: brand-in 0.9s 0.1s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

.shell[data-role='tx'] h1 { color: #ffc49a; }
.shell[data-role='rx'] h1 { color: #9ec8ef; }

.lede {
  margin: 0.75rem 0 0;
  max-width: 36rem;
  color: rgba(220, 240, 236, 0.78);
  font-size: 1.02rem;
  line-height: 1.45;
  animation: brand-in 0.9s 0.18s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}

@keyframes brand-in {
  from { opacity: 0; transform: translateY(16px); }
  to { opacity: 1; transform: none; }
}

.main {
  flex: 1;
  padding: clamp(1.25rem, 4vw, 2.5rem);
  max-width: 920px;
  width: 100%;
  margin: 0 auto;
  box-sizing: border-box;
}

footer {
  padding: 1.25rem clamp(1.25rem, 4vw, 2.5rem) 2rem;
  border-top: 1px solid rgba(0, 220, 190, 0.12);
  color: var(--muted);
  font-size: 0.82rem;
  max-width: 920px;
  margin: 0 auto;
  width: 100%;
  box-sizing: border-box;
}

footer p {
  margin: 0;
  max-width: 48rem;
  line-height: 1.45;
}

footer .credit {
  margin-top: 0.65rem;
  opacity: 0.9;
}

footer .credit a {
  color: var(--accent);
  text-decoration: none;
}

footer .credit a:hover {
  text-decoration: underline;
}
</style>
