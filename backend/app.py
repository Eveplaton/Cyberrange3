from fastapi import FastAPI, Depends, Request
from .database import db, require
from . import access, events, audit, library, reports, training

from .security import router


def accepted(request: Request):
    if request.client:
        with db(readonly=True) as c:
            require(
                not c.execute(
                    "select 1 from denied where ip=? and until>unixepoch()",
                    (request.client.host,),
                ).fetchone()
            )


app = FastAPI(
    dependencies=[Depends(accepted)],
    title="Cyberrange",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
from . import management, resources, live, teaching, coach, wagner, models
app.include_router(models.router, prefix="/api/admin/models")
app.include_router(wagner.router, prefix="/api/wagner")
app.include_router(coach.router, prefix="/api")

app.include_router(teaching.router, prefix="/api/admin")

app.include_router(live.router, prefix="/api")

app.include_router(management.router, prefix="/api")
app.include_router(resources.router, prefix="/api/admin")
app.include_router(router, prefix="/api")
app.add_middleware(audit.AuditMiddleware)
app.include_router(training.router, prefix="/api", tags=["训练与环境"])
app.include_router(audit.router, prefix="/api", tags=["审计"])
app.include_router(access.router, prefix="/api", tags=["账号与授权"])
app.include_router(events.router, prefix="/api/events", tags=["赛事"])

app.include_router(library.router, prefix="/api/v1", tags=["题库与附件"])
app.include_router(reports.router, prefix="/api/v1", tags=["报告评审"])
