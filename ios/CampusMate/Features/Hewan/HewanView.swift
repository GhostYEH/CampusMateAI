import CampusCore
import SwiftUI

struct HewanView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.campus) private var palette
    @Environment(\.openURL) private var openURL
    @State private var failed = false

    var courseID: String? = nil
    var courseName: String? = nil

    private var destination: URL? {
        var origin = (Bundle.main.object(forInfoDictionaryKey: "HewanWebOrigin") as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        #if DEBUG
        if origin.isEmpty, let host = URLComponents(string: app.serverURL)?.host?.lowercased(),
           ["localhost", "127.0.0.1", "[::1]", "::1"].contains(host) {
            origin = "http://127.0.0.1:5174"
        }
        #endif
        return HewanLink.destination(origin: origin, courseID: courseID, allowLocalDebug: AppModel.allowsHTTP)
    }

    var body: some View {
        CampusSecondaryScaffold(title: "河湾学苑") {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    CampusCard {
                        VStack(alignment: .leading, spacing: 12) {
                            Image(systemName: "network").font(.largeTitle).foregroundStyle(palette.primary)
                            Text(courseName?.nonEmpty ?? (courseID == nil ? "自主探究" : "课程探究"))
                                .campusFont(.subtitle).foregroundStyle(palette.textPrimary)
                            Text("在实验台切换学科、操作虚拟设备，也可以通过同学的 UID 申请加入联机课堂。")
                                .campusFont(.body).foregroundStyle(palette.textPrimary)
                            Text("将在浏览器中打开。首次使用请单独登录，应用不会传递登录凭证或作业内容。")
                                .campusFont(.caption).foregroundStyle(palette.muted)
                                .accessibilityIdentifier("hewan.loginHint")
                            if let url = destination {
                                Text(url.host() ?? "").font(.footnote.monospaced()).foregroundStyle(palette.muted)
                                CampusPrimaryButton(title: "打开河湾学苑", systemImage: "safari") {
                                    failed = false
                                    openURL(url) { accepted in
                                        if !accepted { failed = true }
                                    }
                                }
                                .accessibilityIdentifier("hewan.open")
                                if failed {
                                    Text("浏览器未能打开，请确认系统允许打开网页后重试。")
                                        .campusFont(.caption).foregroundStyle(palette.danger)
                                }
                            } else {
                                Text("课堂地址或课程编号不可用，请联系管理员确认河湾学苑主站配置。")
                                    .campusFont(.body).foregroundStyle(palette.danger)
                                    .accessibilityIdentifier("hewan.unavailable")
                            }
                        }
                    }
                    if courseID == nil {
                        NavigationLink { CoursesView() } label: {
                            Label("从图书馆选择课程", systemImage: "books.vertical")
                                .campusFont(.subtitle).foregroundStyle(palette.primary)
                                .padding(.vertical, 10)
                        }
                    }
                }
                .padding(20)
                .frame(maxWidth: 760)
                .frame(maxWidth: .infinity)
            }
        }
    }
}
