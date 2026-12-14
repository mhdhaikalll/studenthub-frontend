import './assets/css/main.css'
import '@fontsource-variable/inter'
import '@fontsource-variable/inter-tight'
import { createApp } from 'vue'
import { createPinia } from 'pinia'
import ui from '@nuxt/ui/vue-plugin'
import { VueQueryPlugin } from '@tanstack/vue-query'
import App from './App.vue'
import router from './router'
import { queryClient } from './lib/query'
import { clearApiCache } from './lib/api-cache'

// Earlier builds cached API responses; nothing writes that cache any more.
void clearApiCache()

createApp(App)
  .use(createPinia())
  .use(router)
  .use(VueQueryPlugin, { queryClient })
  .use(ui)
  .mount('#app')
