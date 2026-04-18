<template>
  <div class="app-shell">
    <div class="bg-orb bg-orb-a"></div>
    <div class="bg-orb bg-orb-b"></div>
    <M3U8Player />
  </div>
</template>

<script setup lang="ts">
import M3U8Player from './components/M3U8Player.vue';
</script>

<style scoped>
.app-shell {
  min-height: 100vh;
  background: linear-gradient(155deg, #eef7ff 0%, #f6fff5 45%, #fff8ec 100%);
  position: relative;
  overflow: hidden;
}

.bg-orb {
  position: absolute;
  width: 420px;
  height: 420px;
  border-radius: 50%;
  filter: blur(60px);
  opacity: 0.2;
  pointer-events: none;
}

.bg-orb-a {
  background: #3ca6ff;
  top: -140px;
  right: -120px;
}

.bg-orb-b {
  background: #ffaf3c;
  bottom: -180px;
  left: -140px;
}
</style>
