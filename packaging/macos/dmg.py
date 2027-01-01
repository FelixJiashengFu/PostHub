from pathlib import Path

stage = Path(defines["stage"])
app = stage / "PostHub.app"
format = "ULMO"
filesystem = "HFS+"
files = [str(app)]
symlinks = {"Applications": "/Applications"}
icon = str(app / "Contents/Resources/PostHub.icns")
background = str(stage / "install.png")
window_rect = ((190, 155), (680, 420))
icon_locations = {"PostHub.app": (176, 206), "Applications": (504, 206)}
icon_size = 112
text_size = 14
show_status_bar = False
show_tab_view = False
show_toolbar = False
show_pathbar = False
show_sidebar = False
