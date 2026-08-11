import { createRouter, createWebHistory } from 'vue-router'
import HomePage from './pages/HomePage.vue'
import TransmitPage from './pages/TransmitPage.vue'
import ReceivePage from './pages/ReceivePage.vue'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: HomePage },
    { path: '/tx', name: 'tx', component: TransmitPage, meta: { title: 'CTTTC TX — Operator' } },
    { path: '/rx', name: 'rx', component: ReceivePage, meta: { title: 'CTTTC RX — Vehicle' } },
  ],
})

router.afterEach((to) => {
  document.title = (to.meta.title as string) || 'CTTTC — Control To Tone To Control'
})
