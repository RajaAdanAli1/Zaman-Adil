import { useEffect } from "react";
import { Route, Routes } from "react-router-dom";
import { ReadingProvider } from "../reading";
import { applyRobots } from "../seo";
import { Password } from "./admin/Account";
import { ArticlesAdmin } from "./admin/ArticlesAdmin";
import { CommentsAdmin } from "./admin/CommentsAdmin";
import { ContributorsAdmin } from "./admin/ContributorsAdmin";
import { Dashboard } from "./admin/Dashboard";
import { Login } from "./admin/Login";
import { MediaAdmin } from "./admin/MediaAdmin";
import { Messages } from "./admin/Messages";
import { ProjectsAdmin } from "./admin/ProjectsAdmin";
import { PublicationsAdmin } from "./admin/PublicationsAdmin";
import { Guard } from "./admin/Shell";
import { TrashAdmin } from "./admin/TrashAdmin";

export default function Admin() {
  useEffect(() => {
    applyRobots("noindex, nofollow");
  }, []);
  return (
    <ReadingProvider>
    <Routes>
      <Route path="login" element={<Login />} />
      <Route element={<Guard />}>
        <Route index element={<Dashboard />} />
        <Route path="publications" element={<PublicationsAdmin />} />
        <Route path="projects" element={<ProjectsAdmin />} />
        <Route path="articles" element={<ArticlesAdmin />} />
        <Route path="contributors" element={<ContributorsAdmin />} />
        <Route path="media" element={<MediaAdmin />} />
        <Route path="comments" element={<CommentsAdmin />} />
        <Route path="messages" element={<Messages />} />
        <Route path="trash" element={<TrashAdmin />} />
        <Route path="password" element={<Password />} />
      </Route>
    </Routes>
    </ReadingProvider>
  );
}
