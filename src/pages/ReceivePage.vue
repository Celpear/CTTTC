<script setup lang="ts">
import AppShell from '../components/AppShell.vue'
import RcReceiver from '../components/RcReceiver.vue'
</script>

<template>
  <AppShell
    brand="CTTTC RX"
    title="Vehicle decode"
    lede="Listen for FSK at 1200 / 2200 Hz from a mic, phone hybrid, or radio audio — recover RC frames and drive the virtual UGV."
    role="rx"
  >
    <RcReceiver />
  </AppShell>
</template>
