<script setup lang="ts">
import AppShell from '../components/AppShell.vue'
import RcController from '../components/RcController.vue'
</script>

<template>
  <AppShell
    brand="CTTTC TX"
    title="Operator link"
    lede="Encode throttle, steer, and horn as telephone-band FSK — out the speaker for air / phone / radio, or over WebSocket as a wired line sim."
    role="tx"
  >
    <RcController />
  </AppShell>
</template>
