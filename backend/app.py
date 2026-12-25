from fastapi import FastAPI
from . import access, events

app = FastAPI(title="Cyberrange")
app.include_router(access.router, prefix="/api", tags=["账号与授权"])
app.include_router(events.router, prefix="/api/events", tags=["赛事"])
from . import library, reports

app.include_router(library.router, prefix="/api/v1", tags=["题库与附件"])
app.include_router(reports.router, prefix="/api/v1", tags=["报告评审"])
