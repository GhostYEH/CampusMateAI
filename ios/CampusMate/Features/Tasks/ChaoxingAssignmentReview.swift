import CampusCore
import SwiftUI

/// Show the synced snapshot locally. Only the course identifier goes to Hewan.
struct ChaoxingAssignmentReviewSection: View {
    @Environment(AppModel.self) private var app
    let task: TaskItem

    @State private var content: ChaoxingAssignmentContent?
    @State private var error: String?
    @State private var wrongOnly = false

    var body: some View {
        CampusCard {
            VStack(alignment: .leading, spacing: 9) {
                Text("作业复习").campusFont(.subtitle).foregroundStyle(CampusJournal.ink)
                if let content {
                    contentBody(content)
                    NavigationLink { HewanView(courseID: content.courseID) } label: {
                        Label("前往河湾学苑", systemImage: "network")
                            .campusFont(.subtitle).foregroundStyle(CampusJournal.blue)
                            .padding(.vertical, 8)
                    }
                } else if let error {
                    Text(error).campusFont(.caption).foregroundStyle(Color(hex: 0x974D42))
                } else {
                    ProgressView("正在读取作业题目…")
                }
            }
        }
        .task(id: task.id) {
            content = nil
            error = nil
            wrongOnly = false
            do {
                let snapshot = try await ChaoxingAssignmentService(client: app.client).content(taskID: task.id)
                guard !Task.isCancelled else { return }
                content = snapshot
            } catch {
                guard !Task.isCancelled else { return }
                self.error = ChaoxingAssignmentPresentation.message(for: error, fallback: "作业题目读取失败")
            }
        }
    }

    @ViewBuilder
    private func contentBody(_ content: ChaoxingAssignmentContent) -> some View {
        if !content.available {
            Text("还没有题目快照。请先到课程页同步学习通作业。")
                .campusFont(.caption).foregroundStyle(CampusJournal.muted)
        } else {
            Text("共 \(content.questions.count) 道题，已批改 \(content.gradedCount) 道，错题 \(content.wrongCount) 道。")
                .campusFont(.caption).foregroundStyle(CampusJournal.muted)
            if !content.current {
                Text("题目快照与当前提交状态不一致，建议先同步作业。")
                    .campusFont(.caption).foregroundStyle(CampusJournal.clay)
            }
            if content.wrongCount > 0 {
                Toggle("只看错题", isOn: $wrongOnly)
                    .campusFont(.caption).foregroundStyle(CampusJournal.ink)
            }
            ForEach(content.questions.filter { !wrongOnly || $0.isCorrect == false }) { question in
                VStack(alignment: .leading, spacing: 5) {
                    Text("第 \(question.number) 题 · \(question.stem)")
                        .campusFont(.body).foregroundStyle(CampusJournal.ink)
                    ForEach(question.options.indices, id: \.self) { index in
                        Text(question.options[index]).campusFont(.caption).foregroundStyle(CampusJournal.muted)
                    }
                    if let correct = question.isCorrect {
                        CampusStatusTag(text: correct ? "正确" : "错题", tone: correct ? .success : .warning)
                    }
                }
                .padding(.vertical, 4)
            }
        }
    }
}
