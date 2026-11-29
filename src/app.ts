import express from "express";
import path from "path";
import cookieParser from "cookie-parser";
import loggerDev from "morgan";
import cors from "cors";
import { pino } from "pino";

import * as indexRouter from "./routes/index";
import * as usersRouter from "./routes/auth-routes";
import * as mailRouter from "./routes/mail-routes";
import { router as adminRouter } from "./routes/admin-routtes";
import { ENVIRONMENT } from "./environment/environment";
import { errorHandler } from "./middlewares/errors-handler.middleware";

export const app = express();
export var logger = pino(ENVIRONMENT.LOGGING.OPTIONS);
const transport = pino.transport(ENVIRONMENT.LOGGING.TRANSPORT);
logger = pino(transport);
// view engine setup
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "pug");

app.use(loggerDev("dev"));

const cookieDomain = (
  process.env.COOKIE_DOMAIN || ".euw.devtunnels.ms"
).replace(/\./g, "\\.");
app.use(
  cors({
    credentials: true,
    origin: [/^http:\/\/localhost(:\d+)?$/, new RegExp(`${cookieDomain}$`)],
    methods:['GET','POST','PUT','DELETE','OPTIONS'],
    allowedHeaders:['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
    preflightContinue:false,
    optionsSuccessStatus:204
  }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

app.use("/", indexRouter.router);
app.use("/users", usersRouter.router);
app.use("/mail", mailRouter.router);
app.use("/admin", adminRouter);

// error handler
app.use(errorHandler)
