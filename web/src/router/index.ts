import { createRouter, createWebHistory } from "vue-router";

const AppLayout = () => import("@/layouts/AppLayout.vue");

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/",
      component: AppLayout,
      children: [
        {
          path: "",
          name: "home",
          component: () => import("@/views/HomeView.vue"),
        },
        {
          path: "feed",
          name: "feed",
          component: () => import("@/views/FeedView.vue"),
        },
        {
          path: "article/:id",
          name: "article",
          component: () => import("@/views/ArticleView.vue"),
        },
        {
          path: "queue",
          name: "queue",
          component: () => import("@/views/QueueView.vue"),
        },
        {
          path: "sources",
          name: "sources",
          component: () => import("@/views/SourcesView.vue"),
        },
        {
          path: "ai-calls",
          name: "ai-calls",
          component: () => import("@/views/AiCallsView.vue"),
        },
        {
          path: "history",
          name: "history",
          component: () => import("@/views/HistoryView.vue"),
        },
      ],
    },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});
