import csv
import io
from calendar import monthrange
from datetime import date, datetime, timedelta
import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from ..security import sanitize_csv_cell


def build_worklog_workbook(employee_name: str, rows: list[dict], year: int, month: int) -> io.BytesIO:
    """Generate a styled Excel tasksheet workbook for a user and month."""
    wb = openpyxl.Workbook()
    ws = wb.active
    selected_date = datetime(year, month, 1)
    ws.title = selected_date.strftime("%b %Y")
    ws.views.sheetView[0].showGridLines = True

    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    data_font = Font(name="Calibri", size=10)
    center_align = Alignment(horizontal="center", vertical="center")
    left_align = Alignment(horizontal="left", vertical="center", wrap_text=True)

    thin_border = Border(
        left=Side(style="thin", color="000000"),
        right=Side(style="thin", color="000000"),
        top=Side(style="thin", color="000000"),
        bottom=Side(style="thin", color="000000"),
    )

    headers = [
        "Date",
        "Day",
        "Shift",
        "In Time",
        "Out Time",
        "Activity Category",
        "Activity Description",
        "Incident/Ticket No.",
        "Hours Spent",
        "WFH/Office",
        "Remarks",
    ]

    ws.merge_cells("A1:K1")
    username_cell = ws["A1"]
    username_cell.value = employee_name
    username_cell.font = Font(name="Calibri", size=12, bold=True)
    username_cell.alignment = center_align
    ws.row_dimensions[1].height = 25

    ws.append(headers)
    for col_num in range(1, len(headers) + 1):
        cell = ws.cell(row=2, column=col_num)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = center_align
        cell.border = thin_border
    ws.row_dimensions[2].height = 22

    for row in rows:
        attendance = row.get("attendance")
        worklog = row.get("worklog")
        formatted_date = row["date"].strftime("%d-%b-%Y")
        day_str = row["day"]

        punch_in = (
            attendance.punch_in.strftime("%I:%M %p")
            if attendance and attendance.punch_in
            else "-"
        )
        punch_out = (
            attendance.punch_out.strftime("%I:%M %p")
            if attendance and attendance.punch_out
            else "-"
        )

        if attendance and attendance.working_hours is not None:
            total_minutes = int(round(attendance.working_hours * 60))
            hours_spent = f"{total_minutes // 60:02d}:{total_minutes % 60:02d}"
        else:
            hours_spent = "-"

        ws.append([
            formatted_date,
            day_str,
            worklog.shift if worklog else "",
            punch_in,
            punch_out,
            worklog.activity_category if worklog else "",
            worklog.activity_description if worklog else "",
            worklog.ticket_number if worklog else "",
            hours_spent,
            worklog.work_location if worklog else "",
            worklog.remarks if worklog else "",
        ])

        current_row = ws.max_row
        description = worklog.activity_description if worklog and worklog.activity_description else ""
        line_count = max(1, len(description) // 50 + 1)
        ws.row_dimensions[current_row].height = line_count * 20

    if ws.max_row >= 3:
        for row in ws.iter_rows(min_row=3, max_row=ws.max_row, min_col=1, max_col=len(headers)):
            for cell in row:
                cell.font = data_font
                cell.border = thin_border
                if cell.column in [1, 2, 3, 4, 5, 8, 9, 10]:
                    cell.alignment = center_align
                else:
                    cell.alignment = left_align

    for col in ws.columns:
        max_len = 0
        col_letter = get_column_letter(col[0].column)
        for cell in col:
            val_str = str(cell.value or "")
            for line in val_str.split("\n"):
                if len(line) > max_len:
                    max_len = len(line)
        ws.column_dimensions[col_letter].width = min(max(max_len + 4, 12), 40)

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output


def build_master_attendance_csv(records: list, holiday_map: dict[date, str]) -> str:
    """Serialize filtered organization-wide attendance records as sanitized CSV."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Date",
        "Day",
        "Employee ID",
        "Employee Name",
        "Company",
        "Shift",
        "Punch In",
        "Punch Out",
        "Working Hours",
        "Comp Off Earned",
    ])

    for r in records:
        day_name = r.date.strftime("%A") if hasattr(r.date, "strftime") else str(r.date)
        day_display = f"{day_name} (Holiday - {holiday_map[r.date]})" if r.date in holiday_map else day_name
        total_minutes = int(round((r.working_hours or 0.0) * 60))
        formatted_hours = f"{total_minutes // 60}:{total_minutes % 60:02d} Hrs"

        writer.writerow([
            r.date.isoformat() if hasattr(r.date, "isoformat") else str(r.date),
            sanitize_csv_cell(day_display),
            sanitize_csv_cell(r.employee_id),
            sanitize_csv_cell(r.employee_name),
            sanitize_csv_cell(r.user.company if r.user and r.user.company else "-"),
            sanitize_csv_cell(r.shift),
            r.punch_in.strftime("%Y-%m-%d %H:%M:%S") if r.punch_in else "",
            r.punch_out.strftime("%Y-%m-%d %H:%M:%S") if r.punch_out else "",
            formatted_hours,
            "Yes" if r.is_comp_off else "No",
        ])
    return output.getvalue()


def build_employee_month_csv(
    employee_name: str,
    records: list,
    holiday_map: dict[date, str],
    year: int,
    month: int,
) -> str:
    """Serialize a full calendar month of attendance for one employee as sanitized CSV."""
    start_date = date(year, month, 1)
    end_date = date(year, month, monthrange(year, month)[1])

    records_by_date: dict[date, list] = {}
    for record in records:
        records_by_date.setdefault(record.date, []).append(record)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Date",
        "Day",
        "Employee Name",
        "Shift",
        "Punch In Time",
        "Punch Out Time",
        "Status",
        "Working Hours",
    ])

    current_date = start_date
    while current_date <= end_date:
        day_name = current_date.strftime("%A")
        day_display = (
            f"{day_name} (Holiday - {holiday_map[current_date]})"
            if current_date in holiday_map
            else day_name
        )

        date_records = records_by_date.get(current_date, [])
        if not date_records:
            status_text = f"Holiday ({holiday_map[current_date]})" if current_date in holiday_map else "Absent"
            writer.writerow([
                current_date.isoformat(),
                sanitize_csv_cell(day_display),
                sanitize_csv_cell(employee_name),
                "",
                "",
                "",
                sanitize_csv_cell(status_text),
                "0:00 Hrs",
            ])
        else:
            for record in date_records:
                total_minutes = int(round((record.working_hours or 0.0) * 60))
                formatted_hours = (
                    f"{total_minutes // 60}:{total_minutes % 60:02d} Hrs"
                    if record.working_hours is not None
                    else ""
                )
                status_text = record.status
                if current_date in holiday_map and status_text != "Present":
                    status_text = f"Holiday ({holiday_map[current_date]})"

                writer.writerow([
                    current_date.isoformat(),
                    sanitize_csv_cell(day_display),
                    sanitize_csv_cell(record.employee_name),
                    sanitize_csv_cell(record.shift),
                    record.punch_in.strftime("%I:%M:%S %p") if record.punch_in else "",
                    record.punch_out.strftime("%I:%M:%S %p") if record.punch_out else "",
                    sanitize_csv_cell(status_text),
                    formatted_hours,
                ])
        current_date += timedelta(days=1)

    return output.getvalue()
